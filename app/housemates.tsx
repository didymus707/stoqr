import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { Screen } from "@/components/ui/Screen";
import { Text } from "@/components/ui/Text";
import { Colors, Radius, Spacing } from "@/constants/theme";
import { Housemate, initialsOf } from "@/lib/split";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/stores/auth";

const c = Colors.light;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function HousematesScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [mates, setMates] = useState<Housemate[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("housemates")
      .select("id, name, email")
      .order("created_at");
    if (loadError) setError("Couldn't load your housemates. Check your connection.");
    else setMates(data ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const trimmedEmail = email.trim();
  const emailBad = trimmedEmail !== "" && !EMAIL_REGEX.test(trimmedEmail);
  const canAdd = name.trim() !== "" && EMAIL_REGEX.test(trimmedEmail) && !saving;

  const add = async () => {
    if (!session || !canAdd) return;
    setSaving(true);
    setError(null);
    const { error: insertError } = await supabase
      .from("housemates")
      .insert({ user_id: session.user.id, name: name.trim(), email: trimmedEmail });
    setSaving(false);
    if (insertError) {
      setError("Couldn't add this housemate. Check your connection and try again.");
      return;
    }
    setName("");
    setEmail("");
    load();
  };

  const remove = async (mate: Housemate) => {
    setMates((prev) => prev.filter((m) => m.id !== mate.id));
    const { error: deleteError } = await supabase.from("housemates").delete().eq("id", mate.id);
    if (deleteError) {
      setError(`Couldn't remove ${mate.name}. Try again.`);
      load();
    }
  };

  const count = mates.length;

  return (
    <Screen
      compact
      title="Housemates"
      footer={<Button label="Done" onPress={() => router.back()} />}
    >
      <Text variant="body" color={c.inkMuted}>
        Split a shop with the people you live with. They get a PayPal request by
        email and pay their share. They don't need stoQr.
      </Text>

      <View style={styles.section}>
        <Text variant="overline" color={c.inkMuted}>
          {count === 0
            ? "just you so far"
            : `you and ${count} ${count === 1 ? "housemate" : "housemates"}`}
        </Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={[styles.avatar, styles.avatarYou]}>
              <Text variant="label" color={c.onInverse}>
                {initialsOf(session?.user.email ?? "You")}
              </Text>
            </View>
            <View style={styles.flex}>
              <Text variant="item">You</Text>
              <Text variant="caption" color={c.inkMuted} numberOfLines={1}>
                Money comes to your PayPal
              </Text>
            </View>
          </View>
          {mates.map((mate) => (
            <View key={mate.id} style={[styles.row, styles.divider]}>
              <View style={styles.avatar}>
                <Text variant="label">{initialsOf(mate.name)}</Text>
              </View>
              <View style={styles.flex}>
                <Text variant="item">{mate.name}</Text>
                <Text variant="caption" color={c.inkMuted} numberOfLines={1}>
                  {mate.email}
                </Text>
              </View>
              <IconButton
                icon="close"
                variant="ghost"
                iconSize={20}
                label={`Remove ${mate.name}`}
                onPress={() => remove(mate)}
              />
            </View>
          ))}
        </View>
      </View>

      <View style={styles.formCard}>
        <Text variant="heading">Add a housemate</Text>
        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Jess"
          autoCapitalize="words"
        />
        <Field
          label="PayPal email"
          icon="mail"
          value={email}
          onChangeText={setEmail}
          placeholder="jess@example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          error={emailBad ? "Enter an email address, like jess@example.com" : null}
          hint="The email they use for PayPal."
        />
        {error ? (
          <Text variant="label" color={c.accentText}>
            {error}
          </Text>
        ) : null}
        <Button
          label={saving ? "Adding…" : "Add housemate"}
          variant="secondary"
          disabled={!canAdd}
          onPress={add}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  section: { gap: Spacing.s8 },
  card: {
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.card,
    overflow: "hidden",
  },
  row: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.s12,
    paddingVertical: 10,
    paddingLeft: Spacing.s16,
    paddingRight: 6,
  },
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
  avatarYou: { backgroundColor: c.inverse, borderColor: c.inverse },
  formCard: {
    backgroundColor: c.surfaceRaised,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: Radius.card,
    padding: Spacing.s16,
    gap: Spacing.s12,
  },
});
