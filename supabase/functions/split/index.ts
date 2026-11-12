// split: the stoQr house treasurer.
// - suggest:   AI guesses who each item is for, learning from past splits
// - send:      sends each housemate a PayPal invoice for their share
// - refresh:   asks PayPal which invoices have been paid
// - remind:    sends a PayPal reminder for an unpaid invoice
// - mark_paid: records a payment made another way (cash, bank transfer)
// - chase:     run daily by Supabase Cron; checks payments, reminds after
//              3 days and sends you a push notification when someone pays
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const PAYPAL_BASE = Deno.env.get("PAYPAL_API_BASE")!;
const CLIENT_ID = Deno.env.get("PAYPAL_CLIENT_ID")!;
const CLIENT_SECRET = Deno.env.get("PAYPAL_CLIENT_SECRET")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const REMIND_AFTER_DAYS = 3;

class BadRequest extends Error {}

type Line = { name: string; amount: string; owner: string };
type Mate = { id: string; name: string; email: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

// Money is handled in pence, so 0.1 + 0.2 never becomes 0.30000000000000004.
const toPence = (value: string | number) => Math.round(Number(value) * 100);
const toPounds = (pence: number) => (pence / 100).toFixed(2);
const gbp = (pence: number) => ({ currency_code: "GBP", value: toPounds(pence) });
const today = () => new Date().toISOString().slice(0, 10);

// ---------- PayPal ----------

// Swap the app's ID and secret for a short-lived PayPal access token.
async function getPayPalToken() {
  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new Error(`PayPal token: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.access_token as string;
}

// Call any PayPal endpoint; throws with PayPal's own message if it fails.
async function paypal(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${PAYPAL_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PayPal ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const statusFromPayPal = (status: string) =>
  status === "PAID" || status === "MARKED_AS_PAID"
    ? "paid"
    : status === "CANCELLED"
      ? "cancelled"
      : "sent";

// ---------- Push notifications (Expo) ----------

async function notify(admin: SupabaseClient, userId: string, title: string, body: string) {
  const { data: tokens } = await admin.from("push_tokens").select("token").eq("user_id", userId);
  if (!tokens?.length) return;
  await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tokens.map((t) => ({ to: t.token, title, body, sound: "default" }))),
  }).catch((e) => console.error("push failed", e));
}

const notifyPaid = (admin: SupabaseClient, r: any) =>
  notify(admin, r.user_id, `${r.name} paid you back`, `£${Number(r.amount).toFixed(2)} with PayPal.`);

// ---------- suggest ----------

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const OWNER_SCHEMA = {
  type: "object",
  properties: {
    owners: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          owner: { type: "string" },
          reason: { type: "string" },
        },
        required: ["index", "owner", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["owners"],
  additionalProperties: false,
};

async function suggestOwners(
  asUser: SupabaseClient,
  userId: string,
  body: { items?: { name: string }[] },
) {
  const items = body.items ?? [];
  if (items.length === 0) throw new BadRequest("Need items to suggest owners for");

  const { data: mates, error } = await asUser.from("housemates").select("id, name");
  if (error) throw error;
  if (!mates?.length) return { owners: items.map((_, index) => ({ index, owner: "shared", reason: "" })) };

  // The last 200 items you've split are what the AI learns from.
  const { data: history } = await asUser
    .from("split_lines")
    .select("name, owner")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);

  const nameOf: Record<string, string> = { shared: "shared", you: "you" };
  mates.forEach((m) => (nameOf[m.id] = m.name));
  const valid = new Set(["shared", "you", ...mates.map((m) => m.id)]);

  const prompt = [
    "You help a UK shared house split a supermarket shop.",
    "Decide who each new item is for. Use the owner ids exactly as given.",
    "",
    "People (owner id: name):",
    "- shared: split between everyone (cleaning, toilet roll, staples)",
    "- you: the person who did the shop",
    ...mates.map((m) => `- ${m.id}: ${m.name}`),
    "",
    "Past items and who they were for (newest first):",
    ...(history ?? []).map((h) => `- ${h.name} -> ${nameOf[h.owner] ?? "shared"}`),
    "",
    "New items:",
    ...items.map((it, i) => `${i}. ${it.name}`),
    "",
    "Rules: follow past choices for the same or very similar items. With no history, household",
    "basics are shared. Only pick a person when the history clearly points to them.",
    "reason: under 6 words, e.g. \"Usually Sam's\" or \"Household basic\".",
  ].join("\n");

  const response = await anthropic.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema: OWNER_SCHEMA } },
    messages: [{ role: "user", content: prompt }],
  } as never);

  if (response.stop_reason === "refusal") throw new Error("AI declined to suggest owners");
  const text = response.content.find((b: { type: string }) => b.type === "text") as
    | { text: string }
    | undefined;
  const parsed = JSON.parse(text?.text ?? '{"owners":[]}') as {
    owners: { index: number; owner: string; reason: string }[];
  };

  // Never trust the model's ids blindly: anything unknown falls back to shared.
  return {
    owners: items.map((_, index) => {
      const hit = parsed.owners.find((o) => o.index === index);
      return hit && valid.has(hit.owner)
        ? { index, owner: hit.owner, reason: hit.reason }
        : { index, owner: "shared", reason: "" };
    }),
  };
}

// ---------- send ----------

async function sendSplit(
  asUser: SupabaseClient,
  admin: SupabaseClient,
  userId: string,
  body: { store?: string; lines?: Line[]; housemateIds?: string[] },
) {
  const store = body.store?.trim();
  const lines = body.lines ?? [];
  const ids = body.housemateIds ?? [];
  if (!store || lines.length === 0 || ids.length === 0) {
    throw new BadRequest("Need a shop, items and at least one housemate");
  }
  if (lines.some((l) => !l.name || !/^\d+\.\d{2}$/.test(l.amount))) {
    throw new BadRequest("Each item needs a name and an amount like 1.45");
  }

  // Row-level security means this only finds the user's own housemates.
  const { data: mates, error } = await asUser
    .from("housemates")
    .select("id, name, email")
    .in("id", ids);
  if (error) throw error;
  if (!mates || mates.length !== ids.length) throw new BadRequest("Unknown housemate");

  const owners = new Set(["shared", "you", ...ids]);
  if (lines.some((l) => !owners.has(l.owner))) {
    throw new BadRequest("Each item must be shared, yours or a housemate's");
  }

  // Shared items are split evenly between you and your housemates.
  // A leftover penny stays with you, never your housemates.
  const sharedPence = lines
    .filter((l) => l.owner === "shared")
    .reduce((t, l) => t + toPence(l.amount), 0);
  const people = mates.length + 1;
  const each = Math.floor(sharedPence / people);
  const totalPence = lines.reduce((t, l) => t + toPence(l.amount), 0);

  const { data: split, error: splitError } = await admin
    .from("splits")
    .insert({ user_id: userId, store, total: toPounds(totalPence) })
    .select("id")
    .single();
  if (splitError) throw splitError;

  // Remember who each item was for, so the next suggestion is better.
  const { error: linesError } = await admin.from("split_lines").insert(
    lines.map((l) => ({ split_id: split.id, user_id: userId, name: l.name, amount: l.amount, owner: l.owner })),
  );
  if (linesError) throw linesError;

  const token = await getPayPalToken();
  for (const mate of mates as Mate[]) {
    const own = lines.filter((l) => l.owner === mate.id);
    const amount = each + own.reduce((t, l) => t + toPence(l.amount), 0);
    if (amount === 0) continue;

    const items = [
      ...(each > 0
        ? [{ name: `Share of shared items (split ${people} ways)`, quantity: "1", unit_amount: gbp(each) }]
        : []),
      ...own.map((l) => ({ name: l.name, quantity: "1", unit_amount: gbp(toPence(l.amount)) })),
    ];

    const { data: request, error: requestError } = await admin
      .from("split_requests")
      .insert({
        split_id: split.id,
        user_id: userId,
        housemate_id: mate.id,
        name: mate.name,
        email: mate.email,
        amount: toPounds(amount),
      })
      .select("id")
      .single();
    if (requestError) throw requestError;

    try {
      const invoice = await paypal(token, "/v2/invoicing/invoices", {
        method: "POST",
        body: JSON.stringify({
          detail: { currency_code: "GBP", note: `Your share of the ${store} shop. Sent with stoQr.` },
          primary_recipients: [
            { billing_info: { name: { given_name: mate.name }, email_address: mate.email } },
          ],
          items,
        }),
      });
      await paypal(token, `/v2/invoicing/invoices/${invoice.id}/send`, {
        method: "POST",
        body: JSON.stringify({ send_to_recipient: true, send_to_invoicer: false }),
      });
      const sent = await paypal(token, `/v2/invoicing/invoices/${invoice.id}`);
      await admin
        .from("split_requests")
        .update({
          paypal_invoice_id: invoice.id,
          pay_link: sent.detail?.metadata?.recipient_view_url,
          status: "sent",
        })
        .eq("id", request.id);
    } catch (e) {
      // One failed invoice shouldn't stop the others from going out.
      console.error(e);
      await admin.from("split_requests").update({ status: "failed" }).eq("id", request.id);
    }
  }

  return { splitId: split.id };
}

// ---------- refresh ----------

// Ask PayPal which invoices have been paid, and save any changes.
async function checkPayments(admin: SupabaseClient, token: string, requests: any[]) {
  const newlyPaid: any[] = [];
  for (const r of requests) {
    if (r.status !== "sent" || !r.paypal_invoice_id) continue;
    const invoice = await paypal(token, `/v2/invoicing/invoices/${r.paypal_invoice_id}`);
    const status = statusFromPayPal(invoice.status);
    if (status === r.status) continue;
    r.status = status;
    r.paid_at = status === "paid" ? new Date().toISOString() : null;
    r.paid_how = status === "paid" ? (invoice.status === "PAID" ? "paypal" : "other") : null;
    await admin
      .from("split_requests")
      .update({ status, paid_at: r.paid_at, paid_how: r.paid_how })
      .eq("id", r.id);
    if (status === "paid") newlyPaid.push(r);
  }
  return newlyPaid;
}

async function refreshSplit(admin: SupabaseClient, userId: string, splitId?: string) {
  if (!splitId) throw new BadRequest("Need a splitId");
  const { data: requests, error } = await admin
    .from("split_requests")
    .select("*")
    .eq("split_id", splitId)
    .eq("user_id", userId)
    .order("created_at");
  if (error) throw error;

  if ((requests ?? []).some((r) => r.status === "sent")) {
    const paid = await checkPayments(admin, await getPayPalToken(), requests ?? []);
    for (const r of paid) await notifyPaid(admin, r);
  }
  return { requests };
}

// ---------- remind / mark_paid ----------

async function ownRequest(admin: SupabaseClient, userId: string, requestId?: string) {
  if (!requestId) throw new BadRequest("Need a requestId");
  const { data: r, error } = await admin
    .from("split_requests")
    .select("*")
    .eq("id", requestId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  if (r.status !== "sent" || !r.paypal_invoice_id) {
    throw new BadRequest("This request isn't waiting for payment");
  }
  return r;
}

async function sendReminder(admin: SupabaseClient, token: string, r: any) {
  await paypal(token, `/v2/invoicing/invoices/${r.paypal_invoice_id}/remind`, {
    method: "POST",
    body: JSON.stringify({ send_to_recipient: true, send_to_invoicer: false }),
  });
  const reminded_at = new Date().toISOString();
  await admin.from("split_requests").update({ reminded_at }).eq("id", r.id);
  return reminded_at;
}

async function remind(admin: SupabaseClient, userId: string, requestId?: string) {
  const r = await ownRequest(admin, userId, requestId);
  return { reminded_at: await sendReminder(admin, await getPayPalToken(), r) };
}

// Paid in cash or by bank transfer: record it on the PayPal invoice too,
// so the housemate stops getting reminders.
async function markPaid(admin: SupabaseClient, userId: string, requestId?: string) {
  const r = await ownRequest(admin, userId, requestId);
  const token = await getPayPalToken();
  await paypal(token, `/v2/invoicing/invoices/${r.paypal_invoice_id}/payments`, {
    method: "POST",
    body: JSON.stringify({ method: "OTHER", payment_date: today(), amount: gbp(toPence(r.amount)) }),
  });
  const paid_at = new Date().toISOString();
  await admin
    .from("split_requests")
    .update({ status: "paid", paid_how: "other", paid_at })
    .eq("id", r.id);
  return { paid_at };
}

// ---------- chase (daily, from Supabase Cron) ----------

async function chase(admin: SupabaseClient) {
  const { data: waiting, error } = await admin
    .from("split_requests")
    .select("*")
    .eq("status", "sent")
    .not("paypal_invoice_id", "is", null);
  if (error) throw error;
  if (!waiting?.length) return { checked: 0, paid: 0, reminded: 0 };

  const token = await getPayPalToken();
  const paid = await checkPayments(admin, token, waiting);
  for (const r of paid) await notifyPaid(admin, r);

  const cutoff = Date.now() - REMIND_AFTER_DAYS * 24 * 60 * 60 * 1000;
  let reminded = 0;
  for (const r of waiting) {
    if (r.status !== "sent") continue;
    const last = new Date(r.reminded_at ?? r.created_at).getTime();
    if (last > cutoff) continue;
    try {
      await sendReminder(admin, token, r);
      reminded++;
      await notify(admin, r.user_id, `Reminded ${r.name}`, `They still owe you £${r.amount}. We've sent a PayPal reminder.`);
    } catch (e) {
      console.error(e);
    }
  }
  return { checked: waiting.length, paid: paid.length, reminded };
}

// ---------- entry point ----------

Deno.serve(async (req) => {
  // Skips row-level security. Only this function writes splits,
  // so the app can't mark its own requests as paid.
  const admin = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const body = await req.json().catch(() => ({}));

    // The daily job proves itself with a shared secret instead of a user sign-in.
    if (body.action === "chase") {
      const secret = Deno.env.get("CRON_SECRET");
      if (!secret || req.headers.get("x-cron-secret") !== secret) {
        return json({ error: "Not allowed" }, 401);
      }
      return json(await chase(admin));
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    // Acts as the signed-in user, so row-level security only shows their own rows.
    const asUser = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await asUser.auth.getUser(authHeader.replace("Bearer ", ""));
    if (!user) return json({ error: "Not signed in" }, 401);

    if (body.action === "suggest") return json(await suggestOwners(asUser, user.id, body));
    if (body.action === "send") return json(await sendSplit(asUser, admin, user.id, body));
    if (body.action === "refresh") return json(await refreshSplit(admin, user.id, body.splitId));
    if (body.action === "remind") return json(await remind(admin, user.id, body.requestId));
    if (body.action === "mark_paid") return json(await markPaid(admin, user.id, body.requestId));
    throw new BadRequest("Unknown action");
  } catch (e) {
    console.error(e);
    const message = e instanceof Error ? e.message : JSON.stringify(e);
    return json({ error: message }, e instanceof BadRequest ? 400 : 502);
  }
});
