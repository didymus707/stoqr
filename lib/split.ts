import { supabase } from "./supabase";

export type Housemate = { id: string; name: string; email: string };

// owner is "shared", "you" or a housemate id
export type SplitLine = { name: string; amount: string; owner: string; reason?: string };

export type SplitRequest = {
  id: string;
  split_id: string;
  name: string;
  email: string;
  amount: string;
  status: "sending" | "sent" | "paid" | "failed" | "cancelled";
  paid_how: "paypal" | "other" | null;
  reminded_at: string | null;
  paid_at: string | null;
  created_at: string;
};

export type ReceiptItem = {
  name: string;
  quantity: number;
  price_each: number | null;
  cupboard_id: string | null;
};

export type Receipt = { store: string; total: number | null; items: ReceiptItem[] };

// Calls an Edge Function and turns its error body into a readable Error.
const invoke = async <T>(fn: string, body: object): Promise<T> => {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  return data as T;
};

export const suggestOwners = (items: { name: string }[]) =>
  invoke<{ owners: { index: number; owner: string; reason: string }[] }>("split", {
    action: "suggest",
    items,
  });

export const sendSplit = (store: string, lines: SplitLine[], housemateIds: string[]) =>
  invoke<{ splitId: string }>("split", {
    action: "send",
    store,
    housemateIds,
    lines: lines.map(({ name, amount, owner }) => ({ name, amount, owner })),
  });

export const refreshSplit = (splitId: string) =>
  invoke<{ requests: SplitRequest[] }>("split", { action: "refresh", splitId });

export const remindRequest = (requestId: string) =>
  invoke<{ reminded_at: string }>("split", { action: "remind", requestId });

export const markRequestPaid = (requestId: string) =>
  invoke<{ paid_at: string }>("split", { action: "mark_paid", requestId });

export const readReceipt = (image: string, mediaType: string) =>
  invoke<Receipt>("read-receipt", { image, mediaType });

export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase())
    .slice(0, 2)
    .join("") || "?";

// Money in pence, so the app shows the same shares the function charges.
export const toPence = (amount: string | number) => Math.round(Number(amount) * 100);
export const toPounds = (pence: number) => (pence / 100).toFixed(2);

export const shareOf = (lines: SplitLine[], mateIds: string[]) => {
  const shared = lines.filter((l) => l.owner === "shared").reduce((t, l) => t + toPence(l.amount), 0);
  const people = mateIds.length + 1;
  const each = Math.floor(shared / people);
  const spare = shared - each * people;
  const own = (id: string) =>
    lines.filter((l) => l.owner === id).reduce((t, l) => t + toPence(l.amount), 0);
  const owed: Record<string, number> = { you: each + spare + own("you") };
  mateIds.forEach((id) => (owed[id] = each + own(id)));
  return { each, spare, owed, people };
};

// Hands data between screens without stuffing it into the URL.
// Set just before navigating, read by the next screen.
let pendingSplit: { store: string; lines: SplitLine[] } | null = null;
let pendingReceipt: Receipt | null = null;

export const setPendingSplit = (value: typeof pendingSplit) => (pendingSplit = value);
export const peekPendingSplit = () => pendingSplit;
export const setPendingReceipt = (value: Receipt | null) => (pendingReceipt = value);
export const peekPendingReceipt = () => pendingReceipt;
