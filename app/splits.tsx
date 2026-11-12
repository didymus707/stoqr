import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { Colors, Radius, Spacing } from "@/constants/theme";
import { supabase } from "@/lib/supabase";

const c = Colors.light;

type SplitRow = {
  id: string;
  store: string;
  total: string;
  created_at: string;
  split_requests: { status: string }[];
};

export default function SplitsScreen() {
  const router = useRouter();
  const [splits, setSplits] = useState<SplitRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      supabase
        .from("splits")
        .select("id, store, total, created_at, split_requests(status)")
        .order("created_at", { ascending: false })
        .limit(30)
        .then(({ data }) => {
          setSplits((data as SplitRow[]) ?? []);
          setLoaded(true);
        });
    }, []),
  );

  return (
    <Screen compact title="Split shops">
      {loaded && splits.length === 0 ? (
        <Text variant="body" color={c.inkMuted}>
          No splits yet. After you confirm a restock or scan a receipt, you can split it with your
          housemates.
        </Text>
      ) : null}
      {splits.length > 0 ? (
        <View style={styles.card}>
          {splits.map((s, i) => {
            const waiting = s.split_requests.filter((r) => r.status === "sent").length;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                onPress={() => router.push(`/split-sent?id=${s.id}`)}
                style={[styles.row, i > 0 && styles.divider]}
              >
                <View style={styles.flex}>
                  <Text variant="item">{s.store}</Text>
                  <Text variant="caption" color={c.inkMuted}>
                    {new Date(s.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} ·{" "}
                    {waiting === 0 ? "Everyone paid" : `${waiting} waiting`}
                  </Text>
                </View>
                <Text variant="price">£{Number(s.total).toFixed(2)}</Text>
                <Icon name="chevron" size={20} strokeWidth={2} color={c.inkSubtle} />
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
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
    gap: Spacing.s12,
    paddingVertical: 10,
    paddingLeft: Spacing.s16,
    paddingRight: Spacing.s12,
  },
  divider: { borderTopWidth: 1, borderTopColor: c.lineSoft },
});
