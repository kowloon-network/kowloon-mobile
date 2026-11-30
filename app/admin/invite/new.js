// New Invite -- create an open link or an individual (emailed) invite. After
// creating, the screen shows the new invite's link and QR code so it can be
// shared straight away, with "Create another" and "Done".

import { useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { InviteCard } from "../../../src/components/admin/InviteCard.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { useInk } from "../../../src/lib/useInk.js";

function Field({ label, children }) {
  return (
    <View className="mb-4">
      <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
        {label}
      </Text>
      {children}
    </View>
  );
}

const inputCls =
  "bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content";

export default function NewInvite() {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const [type, setType] = useState("open"); // open | individual
  const [email, setEmail] = useState("");
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);

  const canSave =
    !saving && (type === "open" || (type === "individual" && email.trim().length > 3));

  function reset() {
    setType("open");
    setEmail("");
    setMaxRedemptions("");
    setNote("");
    setError(null);
    setCreated(null);
  }

  async function handleCreate() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const opts = { type, note: note.trim() || undefined };
      if (type === "individual") opts.email = email.trim();
      if (type === "open" && maxRedemptions.trim()) {
        const n = parseInt(maxRedemptions.trim(), 10);
        if (Number.isFinite(n) && n > 0) opts.maxRedemptions = n;
      }
      const res = await client.admin.createInvite(opts);
      setCreated(res?.invite || res?.created || res);
    } catch (e) {
      setError(e?.message || t("admin.invites.couldntCreate"));
    } finally {
      setSaving(false);
    }
  }

  if (created) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        <AppHeader back title={t("admin.invites.createdTitle")} />
        <ScrollView contentContainerStyle={{ paddingBottom: 96 }}>
          <Text className="font-ui text-sm text-base-content/70 px-5 pt-5">
            {created.type === "individual"
              ? created.email
                ? t("admin.invites.emailedTo", { email: created.email })
                : t("admin.invites.emailedToThem")
              : t("admin.invites.shareThis")}
          </Text>
          <InviteCard invite={created} initiallyShowQr />
          <View className="flex-row px-5 pt-4" style={{ gap: 8 }}>
            <Pressable
              onPress={reset}
              className="flex-1 items-center py-3 border-2 border-base-300"
              accessibilityRole="button"
            >
              <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
                {t("admin.createAnother")}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.back()}
              className="flex-1 items-center py-3 bg-primary"
              accessibilityRole="button"
            >
              <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-primary-content">
                {t("common.done")}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("admin.invites.newInvite")} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 96 }}>
            <Field label={t("admin.invites.typeLabel")}>
              <View className="flex-row" accessibilityRole="radiogroup" accessibilityLabel={t("admin.invites.typeLabel")}>
                {[
                  { key: "open", label: t("admin.invites.type.open") },
                  { key: "individual", label: t("admin.invites.type.individual") },
                ].map((o) => {
                  const active = type === o.key;
                  return (
                    <Pressable
                      key={o.key}
                      onPress={() => setType(o.key)}
                      className={`flex-1 items-center py-2.5 border ${
                        active ? "bg-primary border-primary" : "border-base-300"
                      }`}
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                    >
                      <Text
                        className={`font-ui uppercase tracking-[0.12em] text-[11px] ${
                          active ? "text-primary-content" : "text-base-content/60"
                        }`}
                      >
                        {o.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Field>

            {type === "individual" ? (
              <Field label={t("admin.invites.email")}>
                <TextInput
                  accessibilityLabel={t("admin.invites.email")}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="person@example.com"
                  placeholderTextColor={ink(0.35)}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  className={inputCls}
                />
              </Field>
            ) : (
              <Field label={t("admin.invites.maxOptional")}>
                <TextInput
                  accessibilityLabel={t("admin.invites.maxOptional")}
                  value={maxRedemptions}
                  onChangeText={setMaxRedemptions}
                  placeholder={t("admin.invites.unlimited")}
                  placeholderTextColor={ink(0.35)}
                  keyboardType="number-pad"
                  className={inputCls}
                />
              </Field>
            )}

            <Field label={t("admin.noteOptional")}>
              <TextInput
                accessibilityLabel={t("admin.noteOptional")}
                value={note}
                onChangeText={setNote}
                placeholder={t("admin.invites.notePlaceholder")}
                placeholderTextColor={ink(0.35)}
                className={inputCls}
              />
            </Field>

        {error ? <Text className="font-ui text-xs text-error mb-3">{error}</Text> : null}

        <Pressable
          onPress={handleCreate}
          disabled={!canSave}
          android_ripple={{ color: "rgba(0,0,0,0.08)" }}
          accessibilityRole="button"
          accessibilityLabel={t("admin.invites.createInvite")}
          accessibilityState={{ disabled: !canSave, busy: saving }}
          className={`items-center py-3 bg-primary mt-2 ${canSave ? "" : "opacity-40"}`}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FAF4E8" />
          ) : (
            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
              {t("admin.invites.createInvite")}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
