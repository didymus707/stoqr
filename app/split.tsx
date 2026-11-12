import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { Colors, Radius, Spacing } from "@/constants/theme";
import {
  Housemate,
  SplitLine,
  sendSplit,
  shareOf,
  suggestOwners,
  peekPendingSplit,
  toPence,
  toPounds,
} from "@/lib/split";
import { registerPushToken, turnOnAlerts } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/stores/auth";

const c = Colors.light;

// The restock or receipt screen sets this just before navigating here.
const startingSplit = () => peekPendingSplit();

export default function SplitScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [draft] = useState(startingSplit);
  const [lines, setLines] = useState<SplitLine[]>(draft?.lines ?? []);
  const [mates, setMates] = useState<Housemate[]>([]);
  const [included, setIncluded] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [suggesting, setSuggesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("housemates")
      .select("id, name, email")
      .order("created_at")
      .then(({ data }) => {
        const list = data ?? [];
        setMates(list);
        setIncluded(new Set(list.map((m) => m.id)));
        setLoading(false);
        if (list.length === 0 || lines.length === 0) return;

        // The AI guesses who each item is for from your past splits.
        setSuggesting(true);
        suggestOwners(lines.map((l) => ({ name: l.name })))
          .then(({ owners }) =>
            setLines((prev) =>
              prev.map((l, i) => {
                const hit = owners.find((o) => o.index === i);
                return hit ? { ...l, owner: hit.owner, reason: hit.reason } : l;
              }),
            ),
          )
          .catch((e) => console.warn("suggest failed", e))
          .finally(() => setSuggesting(false));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inIds = useMemo(() => mates.filter((m) => included.has(m.id)).map((m) => m.id), [mates, included]);
  const nameOf = (id: string) =>
    id === "shared" ? "Shared" : id === "you" ? "You" : (mates.find((m) => m.id === id)?.name.split(" ")[0] ?? "Shared");

  // Items for someone who's been taken out of this split become shared again.
  const effective = lines.map((l) =>
    l.owner === "shared" || l.owner === "you" || inIds.includes(l.owner) ? l : { ...l, owner: "shared" },
  );
  const { each, spare, owed, people } = shareOf(effective, inIds);
  const requestPence = inIds.reduce((t, id) => t + (owed[id] ?? 0), 0);
  const totalPence = lines.reduce((t, l) => t + toPence(l.amount), 0);

  const cycleOwner = (index: number) => {
    const options = ["shared", "you", ...inIds];
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== index) return l;
        const current = effective[i].owner;
        return { ...l, owner: options[(options.indexOf(current) + 1) % options.length], reason: undefined };
      }),
    );
  };

  const toggleMate = (id: string) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const send = async () => {
    if (!draft || inIds.length === 0 || requestPence === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      const { splitId } = await sendSplit(draft.store, effective, inIds);
      // So stoQr can tell you when someone pays. Never blocks the split.
      if (session) {
        turnOnAlerts()
          .then((on) => (on ? registerPushToken(session.user.id) : undefined))
          .catch((e) => console.warn("push token", e));
      }
      router.replace(`/split-sent?id=${splitId}`);
    } catch (e) {
      console.warn(e);
      setError("Couldn't send the PayPal requests. Check your connection and try again.");
      setSending(false);
    }
  };

  const others = mates.filter((m) => inIds.includes(m.id)).map((m) => m.name.split(" ")[0]);
  const footHint =
    others.length === 0
      ? "Pick at least one housemate to split with."
      : `${others.length === 2 ? others.join(" and ") : others.join(", ")} ${others.length === 1 ? "gets" : "get"} a PayPal request by email. Nothing is sent until you tap.`;

  if (!draft) {
    return (
      <Screen compact title="Split this shop">
        <Text variant="body" color={c.inkMuted}>
          Nothing to split. Confirm a restock or scan a receipt first.
        </Text>
      </Screen>
    );
  }

  return (
    <Screen
      compact
      title="Split this shop"
      footer={
        mates.length > 0 ? (
          <>
            {error ? (
              <Text variant="label" color={c.accentText} style={styles.center}>
                {error}
              </Text>
            ) : (
              <Text variant="caption" color={c.inkMuted} style={styles.center}>
                {footHint}
              </Text>
            )}
            <Button
              label={sending ? "Sending…" : requestPence === 0 ? "Nothing to request" : "Request with PayPal"}
              value={requestPence > 0 ? `£${toPounds(requestPence)}` : undefined}
              disabled={sending || requestPence === 0 || inIds.length === 0}
              onPress={send}
            />
          </>
        ) : (
          <Button label="Add housemates" onPress={() => router.push("/housemates")} />
        )
      }
    >
      <Text variant="bodySm" color={c.inkMuted}>
        {draft.store} · <Text variant="price">£{toPounds(totalPence)}</Text>
      </Text>

      {loading ? (
        <ActivityIndicator color={c.accent} />
      ) : mates.length === 0 ? (
        <Text variant="body" color={c.inkMuted}>
          Add the people you live with, then come back to split this shop.
        </Text>
      ) : (
        <>
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text variant="overline" color={c.inkMuted}>
                splitting with
              </Text>
              <Pressable onPress={() => router.push("/housemates")} accessibilityRole="link" hitSlop={8}>
                <Text variant="label" color={c.accentText}>
                  Edit housemates
                </Text>
              </Pressable>
            </View>
            <View style={styles.chips}>
              <Chip label="You" selected onPress={() => {}} />
              {mates.map((m) => (
                <Chip
                  key={m.id}
                  label={m.name.split(" ")[0]}
                  selected={included.has(m.id)}
                  onPress={() => toggleMate(m.id)}
                />
              ))}
            </View>
          </View>

          <View style={styles.tip}>
            {suggesting ? <ActivityIndicator size="small" color={c.accentText} /> : null}
            <Text variant="bodySm" color={c.accentText} style={styles.flex}>
              {suggesting
                ? "Working out whose items are whose from your past shops…"
                : "We've guessed whose items are whose from your past shops. Tap who an item is for to change it."}
            </Text>
          </View>

          <View style={styles.card}>
            {effective.map((line, i) => {
              const owner = line.owner;
              const caption =
                owner === "shared"
                  ? `Split ${people} ways`
                  : line.reason
                    ? line.reason
                    : owner === "you"
                      ? "Just you"
                      : `Just ${nameOf(owner)}`;
              return (
                <View key={`${line.name}-${i}`} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={styles.flex}>
                    <Text variant="item">{line.name}</Text>
                    <Text variant="caption" color={c.inkMuted}>
                      {caption}
                    </Text>
                  </View>
                  <Text variant="price">£{line.amount}</Text>
                  <Pressable
                    onPress={() => cycleOwner(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`${line.name} is for ${owner === "shared" ? "everyone" : nameOf(owner)}. Tap to change.`}
                    style={[styles.owner, owner !== "shared" && styles.ownerPicked]}
                  >
                    <Text variant="label" color={owner === "shared" ? c.ink : c.onInverse}>
                      {nameOf(owner)}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>

          <View style={styles.section}>
            <Text variant="overline" color={c.inkMuted}>
              who pays what
            </Text>
            <View style={styles.card}>
              {["you", ...inIds].map((id, i) => {
                const share = each + (id === "you" ? spare : 0);
                const own = (owed[id] ?? 0) - share;
                return (
                  <View key={id} style={[styles.row, i > 0 && styles.divider]}>
                    <View style={styles.flex}>
                      <Text variant="item">{nameOf(id)}</Text>
                      <Text variant="caption" color={c.inkMuted}>
                        {id === "you"
                          ? "You paid at the till, so this isn't requested"
                          : `Shared items £${toPounds(share)}${own > 0 ? ` + their own £${toPounds(own)}` : ""}`}
                      </Text>
                    </View>
                    <Text variant="price">£{toPounds(owed[id] ?? 0)}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  section: { gap: Spacing.s8 },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.s8 },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.s8,
    padding: Spacing.s12,
    borderRadius: Radius.field,
    backgroundColor: c.accentSoft,
  },
  card: {
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.card,
    overflow: "hidden",
  },
  row: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: Spacing.s8,
    paddingLeft: Spacing.s16,
    paddingRight: Spacing.s8,
  },
  divider: { borderTopWidth: 1, borderTopColor: c.lineSoft },
  owner: {
    minWidth: 76,
    height: 44,
    paddingHorizontal: Spacing.s12,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  ownerPicked: { backgroundColor: c.inverse, borderColor: c.inverse },
});
