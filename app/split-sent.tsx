import { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { Colors, Radius, Spacing } from "@/constants/theme";
import {
  SplitRequest,
  initialsOf,
  markRequestPaid,
  refreshSplit,
  remindRequest,
  toPence,
  toPounds,
} from "@/lib/split";
import { supabase } from "@/lib/supabase";

const c = Colors.light;

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function SplitSentScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [store, setStore] = useState("");
  const [requests, setRequests] = useState<SplitRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Asks PayPal for the latest status every time you open this screen.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      supabase
        .from("splits")
        .select("store")
        .eq("id", id)
        .single()
        .then(({ data }) => setStore(data?.store ?? ""));
      refreshSplit(id)
        .then(({ requests: latest }) => setRequests(latest))
        .catch((e) => {
          console.warn(e);
          setError("Couldn't check PayPal just now. Open this screen again to retry.");
        })
        .finally(() => setLoading(false));
    }, [id]),
  );

  const patch = (requestId: string, change: Partial<SplitRequest>) =>
    setRequests((prev) => prev.map((r) => (r.id === requestId ? { ...r, ...change } : r)));

  const remind = async (r: SplitRequest) => {
    setBusy(r.id);
    setError(null);
    setNotice(null);
    try {
      const { reminded_at } = await remindRequest(r.id);
      patch(r.id, { reminded_at });
      setNotice(`Reminder sent. PayPal has emailed ${r.name} again.`);
    } catch (e) {
      console.warn(e);
      setError(`Couldn't remind ${r.name}. Try again.`);
    } finally {
      setBusy(null);
    }
  };

  const markPaid = async (r: SplitRequest) => {
    setBusy(r.id);
    setError(null);
    setNotice(null);
    try {
      const { paid_at } = await markRequestPaid(r.id);
      patch(r.id, { status: "paid", paid_how: "other", paid_at });
    } catch (e) {
      console.warn(e);
      setError(`Couldn't mark ${r.name} as paid. Try again.`);
    } finally {
      setBusy(null);
    }
  };

  const active = requests.filter((r) => r.status !== "cancelled");
  const total = active.reduce((t, r) => t + toPence(r.amount), 0);
  const paid = active.filter((r) => r.status === "paid").reduce((t, r) => t + toPence(r.amount), 0);
  const paidCount = active.filter((r) => r.status === "paid").length;
  const pct = total === 0 ? 0 : Math.round((paid / total) * 100);

  return (
    <Screen
      compact
      title="Requests sent"
      onBack={() => router.replace("/")}
      footer={<Button label="Done" onPress={() => router.replace("/")} />}
    >
      {store ? (
        <Text variant="bodySm" color={c.inkMuted}>
          {store}
        </Text>
      ) : null}

      {loading ? (
        <ActivityIndicator color={c.accent} />
      ) : (
        <>
          <View style={styles.stat}>
            <Text variant="overline" color={c.onInverseMuted}>
              paid back
            </Text>
            <Text variant="numberXl" color={c.onInverse}>
              £{toPounds(paid)}{" "}
              <Text variant="body" color={c.onInverseMuted}>
                of £{toPounds(total)}
              </Text>
            </Text>
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: pct }}
            >
              <View style={[styles.fill, { width: `${pct}%` }]} />
            </View>
            <Text variant="bodySm" color={c.onInverseMuted}>
              {paidCount === active.length ? "Everyone has paid" : `${paidCount} of ${active.length} paid`}
            </Text>
          </View>

          <View style={styles.card}>
            {requests.map((r, i) => {
              const isPaid = r.status === "paid";
              const waiting = r.status === "sent";
              const detail = isPaid
                ? r.paid_how === "paypal"
                  ? `Paid with PayPal${r.paid_at ? ` · ${when(r.paid_at)}` : ""}`
                  : "Marked as paid by you"
                : r.status === "failed"
                  ? "Couldn't send this request"
                  : r.status === "cancelled"
                    ? "Cancelled"
                    : r.reminded_at
                      ? `Reminded ${when(r.reminded_at)}`
                      : `Request sent ${when(r.created_at)}`;
              return (
                <View key={r.id} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={styles.rowHead}>
                    <View style={styles.avatar}>
                      <Text variant="label">{initialsOf(r.name)}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text variant="item">
                        {r.name} <Text variant="price">£{Number(r.amount).toFixed(2)}</Text>
                      </Text>
                      <Text variant="caption" color={c.inkMuted}>
                        {detail}
                      </Text>
                    </View>
                    <View style={[styles.pill, isPaid ? styles.pillPaid : styles.pillWaiting]}>
                      <Text variant="label" color={isPaid ? c.ok : c.accentText}>
                        {isPaid ? "Paid" : waiting ? "Waiting" : r.status === "failed" ? "Not sent" : "Cancelled"}
                      </Text>
                    </View>
                  </View>
                  {waiting ? (
                    <View style={styles.actions}>
                      <Button
                        label={busy === r.id ? "…" : "Send a reminder"}
                        size="sm"
                        variant="outline"
                        disabled={busy !== null}
                        onPress={() => remind(r)}
                      />
                      <Button
                        label="Mark as paid"
                        size="sm"
                        variant="ghost"
                        disabled={busy !== null}
                        onPress={() => markPaid(r)}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          {error ? (
            <Text variant="label" color={c.accentText}>
              {error}
            </Text>
          ) : notice ? (
            <Text variant="label" color={c.ok} accessibilityLiveRegion="polite">
              {notice}
            </Text>
          ) : null}
          <Text variant="bodySm" color={c.inkMuted}>
            stoQr checks PayPal every day, reminds anyone who hasn't paid after 3 days, and tells
            you when someone pays. Paid you another way? Mark it as paid.
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stat: {
    backgroundColor: c.inverse,
    borderRadius: Radius.card,
    padding: 18,
    gap: 10,
  },
  track: {
    height: 8,
    borderRadius: 4,
    backgroundColor: c.inverseRaised,
    overflow: "hidden",
  },
  fill: { height: 8, borderRadius: 4, backgroundColor: c.accent },
  card: {
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.card,
    overflow: "hidden",
  },
  row: { paddingVertical: Spacing.s12, paddingHorizontal: Spacing.s16, gap: 10 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: Spacing.s12 },
  divider: { borderTopWidth: 1, borderTopColor: c.lineSoft },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: Radius.pill,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: { height: 28, paddingHorizontal: 10, borderRadius: Radius.pill, justifyContent: "center" },
  pillPaid: { backgroundColor: c.okSoft },
  pillWaiting: { backgroundColor: c.accentSoft },
  actions: { flexDirection: "row", gap: Spacing.s8, paddingLeft: 52 },
});
