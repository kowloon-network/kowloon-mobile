// Create an account directly via the admin API, skipping registration
// (invite codes, open/closed registration).
//
// Two things this has to get right that a plain form wouldn't:
//  - the username is a handle — it becomes @user@domain and the actor URL —
//    so it's validated as a slug here rather than letting the server 400;
//  - when no password is supplied the server generates one and returns it
//    exactly ONCE. Losing it strands the new account, so the result screen
//    holds it until dismissed and offers a copy button.

import { useState } from "react";
import { useTranslation } from "react-i18next";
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
import { Check, Copy } from "lucide-react-native";

import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { Field } from "../../../src/components/ui/Field.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { useInk } from "../../../src/lib/useInk.js";

// expo-clipboard needs a native module; guard so a stripped build won't crash
// (same pattern as app/admin/invites.js). The password is on screen to read
// either way, so a no-op fallback only costs the convenience of one tap.
let Clipboard;
try {
  Clipboard = require("expo-clipboard");
} catch {
  Clipboard = { setStringAsync: async () => {} };
}

const USERNAME_RE = /^[a-z0-9_]{2,32}$/;

export default function NewAdminUser() {
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const { t } = useTranslation();

  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  const badUsername = username.length > 0 && !USERNAME_RE.test(username);
  const badPassword = password.length > 0 && password.length < 8;
  const canSubmit =
    username.length > 0 && !badUsername && !badPassword && !submitting;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await client.admin.createUser({
        username,
        name: name || undefined,
        email: email || undefined,
        password: password || undefined,
      });
      setCreated(res);
    } catch (e) {
      setError(e?.message || t("admin.userNew.couldNotCreateApp"));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyPassword() {
    await Clipboard.setStringAsync(created.generatedPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function reset() {
    setUsername("");
    setName("");
    setEmail("");
    setPassword("");
    setError(null);
    setCreated(null);
    setCopied(false);
  }

  if (created) {
    return (
      <SafeAreaView
        className="flex-1 bg-base-100"
        edges={["left", "right", "bottom"]}
      >
        <AppHeader back title={t("admin.userNew.createdApp")} />
        <ScrollView contentContainerStyle={{ padding: 24 }}>
          <Text className="font-ui text-base text-base-content mb-5">
            {t("admin.userNew.readyApp", { name: created.user?.id })}
          </Text>

          {created.generatedPassword ? (
            <View className="border-2 border-primary bg-base-200 p-4 mb-5">
              <Text className="font-ui uppercase tracking-[0.22em] text-[11px] text-base-content/70 mb-2">
                {t("admin.userNew.generatedPassword")}
              </Text>
              <View className="flex-row items-center">
                <Text className="flex-1 font-mono text-base text-base-content">
                  {created.generatedPassword}
                </Text>
                <Pressable
                  onPress={copyPassword}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={copied ? t("admin.userNew.passwordCopied") : t("admin.userNew.copyPassword")}
                  className="ps-3"
                >
                  {copied ? (
                    <Check size={18} color={ink(0.55)} strokeWidth={1.75} />
                  ) : (
                    <Copy size={18} color={ink(0.55)} strokeWidth={1.75} />
                  )}
                </Pressable>
              </View>
              <Text className="font-ui text-xs text-base-content/50 mt-3">
                {t("admin.userNew.passwordOnceApp")}
              </Text>
            </View>
          ) : (
            <Text className="font-ui text-xs text-base-content/50 mb-5">
              {t("admin.userNew.signInWithSet")}
            </Text>
          )}

          <Button label={t("admin.userNew.createAnother")} variant="secondary" onPress={reset} />
          <View className="h-3" />
          <Button label={t("common.done")} onPress={() => router.back()} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      className="flex-1 bg-base-100"
      edges={["left", "right", "bottom"]}
    >
      <AppHeader back title={t("admin.userNew.title")} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <Field
            label={t("auth.username")}
            value={username}
            onChangeText={setUsername}
            placeholder={t("admin.userNew.usernamePlaceholder")}
            autoCapitalize="none"
            error={
              badUsername
                ? t("admin.userNew.badUsernameApp")
                : undefined
            }
            hint={
              badUsername
                ? undefined
                : t("admin.userNew.usernameHintApp")
            }
          />

          <Field
            label={t("auth.displayName")}
            value={name}
            onChangeText={setName}
            placeholder={t("admin.userNew.namePlaceholder")}
            autoCapitalize="words"
          />

          <Field
            label={t("auth.email")}
            value={email}
            onChangeText={setEmail}
            placeholder={t("admin.userNew.emailPlaceholder")}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Field
            label={t("auth.password")}
            value={password}
            onChangeText={setPassword}
            placeholder={t("admin.userNew.passwordPlaceholder")}
            autoCapitalize="none"
            error={badPassword ? t("admin.userNew.badPassword") : undefined}
            hint={
              badPassword
                ? undefined
                : t("admin.userNew.passwordHint")
            }
          />
        </ScrollView>

        {/* Sticky footer — always visible above keyboard */}
        <View className="px-6 pt-3 pb-2 bg-base-100">
          {error ? (
            <Text className="font-ui text-sm text-error mb-3">{error}</Text>
          ) : null}
          <Pressable
            onPress={canSubmit ? submit : undefined}
            disabled={!canSubmit}
            accessibilityRole="button"
            accessibilityLabel={t("admin.userNew.createUser")}
            accessibilityState={{ disabled: !canSubmit, busy: submitting }}
            className="bg-primary items-center justify-center h-12 mb-3"
            android_ripple={{ color: "rgba(255,255,255,0.15)" }}
            style={{ opacity: canSubmit ? 1 : 0.5 }}
          >
            {submitting ? (
              <ActivityIndicator color="#FAF4E8" />
            ) : (
              <Text className="font-ui uppercase tracking-[0.14em] text-sm text-primary-content">
                {t("admin.userNew.createUser")}
              </Text>
            )}
          </Pressable>
          <Button label={t("common.cancel")} variant="ghost" onPress={() => router.back()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
