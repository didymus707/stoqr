import { useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { Colors, Radius, Spacing } from "@/constants/theme";
import { Receipt, readReceipt, setPendingReceipt, setPendingSplit, toPence, toPounds } from "@/lib/split";

const c = Colors.light;

type Phase = "pick" | "reading" | "done";

export default function ScanReceiptScreen() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("pick");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (from: "camera" | "library") => {
    setError(null);
    const permission =
      from === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(
        from === "camera"
          ? "stoQr needs the camera to read receipts. Turn it on in your phone's Settings."
          : "stoQr needs access to your photos to read a receipt. Turn it on in your phone's Settings.",
      );
      return;
    }

    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.5, base64: true };
    const result =
      from === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.base64) return;

    setPhase("reading");
    try {
      const read = await readReceipt(asset.base64, asset.mimeType ?? "image/jpeg");
      setReceipt(read);
      setPhase("done");
    } catch (e) {
      console.warn(e);
      setError("Couldn't read that receipt. Try again with the whole receipt flat and well lit.");
      setPhase("pick");
    }
  };

  const items = receipt?.items ?? [];
  const priced = items.filter((it) => it.price_each !== null);
  const unpriced = items.filter((it) => it.price_each === null);
  const matched = items.filter((it) => it.cupboard_id);
  const itemsPence = priced.reduce((t, it) => t + toPence(it.price_each!) * it.quantity, 0);
  const totalPence = receipt?.total != null ? toPence(receipt.total) : null;
  const mismatch = totalPence !== null && totalPence !== itemsPence;

  const splitLines = () =>
    priced.map((it) => ({
      name: it.quantity > 1 ? `${it.name} ×${it.quantity}` : it.name,
      amount: toPounds(toPence(it.price_each!) * it.quantity),
      owner: "shared",
    }));

  // Cupboard items go through Confirm restock first; that screen then opens the split.
  const restockAndSplit = () => {
    if (!receipt) return;
    setPendingReceipt(receipt);
    setPendingSplit({ store: receipt.store, lines: splitLines() });
    const ids = [...new Set(matched.map((it) => it.cupboard_id))].join(",");
    router.replace(`/confirm-restock?ids=${ids}&from=receipt`);
  };

  const splitOnly = () => {
    if (!receipt) return;
    setPendingReceipt(null);
    setPendingSplit({ store: receipt.store, lines: splitLines() });
    router.replace("/split");
  };

  return (
    <Screen
      compact
      title="Scan a receipt"
      footer={
        phase === "done" ? (
          <>
            {matched.length > 0 ? (
              <Button label={`Restock ${matched.length} and split`} onPress={restockAndSplit} />
            ) : null}
            <Button
              label="Just split this shop"
              variant={matched.length > 0 ? "ghost" : "primary"}
              disabled={priced.length === 0}
              onPress={splitOnly}
            />
          </>
        ) : phase === "pick" ? (
          <>
            <Button label="Take a photo" onPress={() => pick("camera")} />
            <Button label="Choose a photo" variant="ghost" onPress={() => pick("library")} />
          </>
        ) : null
      }
    >
      {phase === "pick" ? (
        <>
          <View style={styles.hero}>
            <Icon name="printer" size={40} color={c.onInverse} />
            <Text variant="heading" color={c.onInverse} style={styles.center}>
              Fit the whole receipt in the photo
            </Text>
            <Text variant="bodySm" color={c.onInverseMuted} style={styles.center}>
              Flat and well lit works best. stoQr reads the items and prices, matches them to your
              cupboard and gets them ready to split.
            </Text>
          </View>
          <Text variant="caption" color={c.inkMuted} style={styles.center}>
            The photo is only used to read your items. We don't keep it.
          </Text>
        </>
      ) : null}

      {phase === "reading" ? (
        <View style={styles.reading} accessibilityLiveRegion="polite">
          <ActivityIndicator color={c.accent} size="large" />
          <Text variant="titleSm">Reading your receipt…</Text>
          <Text variant="bodySm" color={c.inkMuted}>
            Finding items, packs and prices
          </Text>
        </View>
      ) : null}

      {phase === "done" && receipt ? (
        <>
          <View>
            <Text variant="titleSm">
              Found {items.length} {items.length === 1 ? "item" : "items"}
            </Text>
            <Text variant="bodySm" color={c.inkMuted}>
              {receipt.store}
              {totalPence !== null ? ` · receipt total £${toPounds(totalPence)}` : ""}
            </Text>
          </View>

          {unpriced.length > 0 || mismatch ? (
            <View style={styles.warn}>
              <Text variant="bodySm" color={c.accentText}>
                {unpriced.length > 0
                  ? `We couldn't read the price for ${unpriced.map((it) => it.name).join(", ")}. `
                  : ""}
                {mismatch
                  ? `The items come to £${toPounds(itemsPence)}, but the receipt says £${toPounds(totalPence!)}. Check the prices on the next screen.`
                  : "Add it on the next screen."}
              </Text>
            </View>
          ) : null}

          <View style={styles.card}>
            {items.map((it, i) => (
              <View key={`${it.name}-${i}`} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.flex}>
                  <Text variant="item">
                    {it.name}
                    {it.quantity > 1 ? ` ×${it.quantity}` : ""}
                  </Text>
                  <Text variant="caption" color={it.cupboard_id ? c.ok : c.inkMuted}>
                    {it.cupboard_id ? "In your cupboard" : "Not in your cupboard"}
                  </Text>
                </View>
                <Text variant="price" color={it.price_each === null ? c.accentText : c.ink}>
                  {it.price_each === null ? "—" : `£${toPounds(toPence(it.price_each) * it.quantity)}`}
                </Text>
              </View>
            ))}
          </View>
          <Button label="Retake photo" variant="ghost" size="sm" onPress={() => setPhase("pick")} />
        </>
      ) : null}

      {error ? (
        <Text variant="label" color={c.accentText} style={styles.center}>
          {error}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  center: { textAlign: "center" },
  hero: {
    backgroundColor: c.inverse,
    borderRadius: Radius.hero,
    paddingVertical: Spacing.s32,
    paddingHorizontal: Spacing.s20,
    alignItems: "center",
    gap: Spacing.s12,
  },
  reading: { alignItems: "center", gap: Spacing.s8, paddingVertical: Spacing.s48 },
  warn: { padding: Spacing.s12, borderRadius: Radius.field, backgroundColor: c.accentSoft },
  card: {
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.card,
    overflow: "hidden",
  },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.s12,
    paddingVertical: Spacing.s8,
    paddingHorizontal: Spacing.s16,
  },
  divider: { borderTopWidth: 1, borderTopColor: c.lineSoft },
});
