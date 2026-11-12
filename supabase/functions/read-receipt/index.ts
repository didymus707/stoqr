// read-receipt: Claude reads a photo of a supermarket receipt and matches
// each line to the user's cupboard. The photo is never stored.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const anthropic = new Anthropic({ apiKey: Deno.env.get("ANTHROPIC_API_KEY") });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const RECEIPT_SCHEMA = {
  type: "object",
  properties: {
    store: { type: "string" },
    total: { type: ["number", "null"] },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          quantity: { type: "integer" },
          price_each: { type: ["number", "null"] },
          cupboard_id: { type: ["string", "null"] },
        },
        required: ["name", "quantity", "price_each", "cupboard_id"],
        additionalProperties: false,
      },
    },
  },
  required: ["store", "total", "items"],
  additionalProperties: false,
};

const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"];

Deno.serve(async (req) => {
  const authHeader = req.headers.get("Authorization") ?? "";
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await asUser.auth.getUser(authHeader.replace("Bearer ", ""));
  if (!user) return json({ error: "Not signed in" }, 401);

  try {
    const { image, mediaType } = await req.json();
    if (typeof image !== "string" || !MEDIA_TYPES.includes(mediaType)) {
      return json({ error: "Send a JPEG, PNG or WebP photo as base64" }, 400);
    }

    // Row-level security limits this to the user's own cupboard.
    const { data: cupboard } = await asUser.from("items").select("id, name").limit(300);

    const prompt = [
      "Read this UK supermarket receipt.",
      "- store: the shop's name, plus the branch if printed (e.g. \"Aldi, Streatham\").",
      "- total: the receipt total in pounds, or null if you can't read it.",
      "- items: one entry per product. Merge repeated lines into one with a quantity.",
      "  name: a plain, readable name the way a person would say it",
      "  (\"SEMI SKIM 4PT\" -> \"Semi-skimmed milk, 4 pints\").",
      "  price_each: the price of one, in pounds. null if you can't read it - never guess.",
      "  Skip discounts, bag charges, totals, card and change lines.",
      "- cupboard_id: the id of the matching item from this cupboard, or null if none clearly matches:",
      ...(cupboard ?? []).map((c) => `  ${c.id}: ${c.name}`),
    ].join("\n");

    const response = await anthropic.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: RECEIPT_SCHEMA } },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
            { type: "text", text: prompt },
          ],
        },
      ],
    } as never);

    if (response.stop_reason === "refusal") return json({ error: "Couldn't read this receipt" }, 422);
    const text = response.content.find((b: { type: string }) => b.type === "text") as
      | { text: string }
      | undefined;
    const receipt = JSON.parse(text?.text ?? "{}");

    // Only keep cupboard ids that really are this user's.
    const ids = new Set((cupboard ?? []).map((c) => c.id));
    receipt.items = (receipt.items ?? []).map((it: { cupboard_id: string | null }) => ({
      ...it,
      cupboard_id: it.cupboard_id && ids.has(it.cupboard_id) ? it.cupboard_id : null,
    }));
    return json(receipt);
  } catch (e) {
    console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});
