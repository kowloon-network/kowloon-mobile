// Change email.
//
// Posts to /auth/change-email via client.auth.changeEmail(). The server asks
// for the current password because the email address is how an account is
// recovered: whoever controls it can reset the password. The new address
// starts unverified and is sent a confirmation link.

import { useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../../src/components/ui/Button.jsx";
import { Field } from "../../src/components/ui/Field.jsx";
import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ChangeEmail() {
  const router = useRouter();
  const { t } = useTranslation();
  const client = useActiveClient();
  const me = client?.auth?.getUser?.() || null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [resend, setResend] = useState("idle"); // idle | sending | sent | failed

  async function resendLink() {
    if (!me?.email) return;
    setResend("sending");
    try {
      await client.auth.resendVerification({ email: me.email });
      setResend("sent");
    } catch {
      setResend("failed");
    }
  }

  const canSave = EMAIL_RE.test(email.trim()) && password.length > 0 && !saving;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await client.auth.changeEmail({ password, email: email.trim() });
      setDone(res);
      setPassword("");
    } catch (e) {
      setError(e?.message || t("profile.changeEmailFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right", "bottom"]}>
      <AppHeader back title={t("profile.email")} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          {done ? (
            <Text className="font-ui text-base text-base-content/80 leading-6">
              {done.verificationSent
                ? t("settings.emailNowIs", { email: done.email })
                : t("settings.emailNowIsNoMail", { email: done.email })}
            </Text>
          ) : (
            <>
              <Text className="font-ui text-xs text-base-content/50 mb-6">
                {t("profile.emailHint")}
              </Text>
              {me?.email ? (
                <View className="mb-5">
                  <Text className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50 mb-1">
                    {t("profile.currentEmail")}
                  </Text>
                  <Text className="font-ui text-base text-base-content">{me.email}</Text>
                  {me.emailVerified === false ? (
                    <>
                      <Text className="font-ui text-xs text-base-content/50 mt-1">
                        {resend === "sent"
                          ? t("settings.verificationResent")
                          : resend === "failed"
                          ? t("settings.verificationResendFailed")
                          : t("profile.emailUnverified")}
                      </Text>
                      {resend !== "sent" ? (
                        <Pressable
                          onPress={resendLink}
                          disabled={resend === "sending"}
                          hitSlop={8}
                          className="mt-2 self-start"
                          accessibilityRole="button"
                        >
                          <Text className="font-ui text-sm text-primary">
                            {resend === "sending" ? t("settings.sendingLink") : t("settings.resendLink")}
                          </Text>
                        </Pressable>
                      ) : null}
                    </>
                  ) : null}
                </View>
              ) : null}
              <Field
                label={t("profile.newEmail")}
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
              />
              <Field
                label={t("profile.currentPassword")}
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
              />
            </>
          )}
        </ScrollView>

        <View className="px-6 pt-3 pb-2 bg-base-100">
          {error ? <Text className="font-ui text-sm text-error mb-3">{error}</Text> : null}
          {done ? (
            <Button label={t("common.done")} onPress={() => router.back()} />
          ) : (
            <>
              <Pressable
                onPress={canSave ? save : undefined}
                disabled={!canSave}
                className="bg-primary items-center justify-center h-12 mb-3"
                android_ripple={{ color: "rgba(255,255,255,0.15)" }}
                style={{ opacity: canSave ? 1 : 0.5 }}
                accessibilityRole="button"
                accessibilityLabel={t("profile.changeEmail")}
                accessibilityState={{ disabled: !canSave, busy: saving }}
              >
                {saving ? (
                  <ActivityIndicator color="#FAF4E8" />
                ) : (
                  <Text className="font-ui uppercase tracking-[0.14em] text-sm text-primary-content">
                    {t("profile.changeEmail")}
                  </Text>
                )}
              </Pressable>
              <Button label={t("common.cancel")} variant="ghost" onPress={() => router.back()} />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
