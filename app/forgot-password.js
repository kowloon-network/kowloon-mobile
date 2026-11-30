// Forgot your password? Asks your server to email a reset link. The link
// opens the server's web reset page (the same one the website uses), so this
// screen only has to start the process.
//
// The server is worked out from your Kowloon ID, prefilled from the login
// screen when you'd already typed it. The server answers the same whether or
// not the address is registered, so the confirmation says "if".

import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AccessibilityInfo, KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Field } from "../src/components/ui/Field.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import { parseKowloonId, inferBaseUrl } from "../src/lib/identity.js";
import { makeEphemeralClient } from "../src/lib/client.js";
import { TabletColumns } from "../src/components/layout/TabletColumns.jsx";

export default function ForgotPassword() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { t } = useTranslation();
  const [kowloonId, setKowloonId] = useState(typeof params.id === "string" ? params.id : "");
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  // Read errors aloud on iOS; Android hears them via accessibilityLiveRegion.
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  async function handleSubmit() {
    setError(null);
    const parsed = parseKowloonId(kowloonId);
    if (!parsed) {
      setError(t("auth.forgotEnterKowloonId"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("auth.forgotEnterEmail"));
      return;
    }
    setSending(true);
    try {
      const client = makeEphemeralClient(inferBaseUrl(parsed.domain));
      await client.auth.requestPasswordReset({ email: email.trim() });
      setSent(true);
    } catch (e) {
      setError(
        e?.name === "NetworkError"
          ? t("auth.forgotNetworkError", { domain: parsed.domain })
          : e?.message || t("auth.somethingWrongRetry")
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100">
      <TabletColumns sidebar={false}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            <View className="flex-1 px-6 pt-10 pb-8">
              <Eyebrow>{t("auth.resetPassword")}</Eyebrow>
              <Heading className="text-4xl mt-2 mb-6 leading-tight">
                {sent ? t("auth.checkEmailHeading") : t("auth.forgotYourPassword")}
              </Heading>

              {sent ? (
                <>
                  <Text className="font-ui text-base text-base-content/75 leading-6 mb-6">
                    {t("auth.forgotSent", {
                      email: email.trim(),
                      domain: parseKowloonId(kowloonId)?.domain,
                    })}
                  </Text>
                  <Button label={t("auth.backToSignIn")} onPress={() => router.back()} />
                </>
              ) : (
                <>
                  <Text className="font-ui text-base text-base-content/75 leading-6 mb-6">
                    {t("auth.forgotIntro")}
                  </Text>
                  <Field
                    label={t("auth.kowloonId")}
                    value={kowloonId}
                    onChangeText={setKowloonId}
                    placeholder={t("auth.kowloonIdPlaceholder")}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  <Field
                    label={t("auth.emailOnAccount")}
                    value={email}
                    onChangeText={setEmail}
                    placeholder={t("auth.emailPlaceholder")}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                  {error ? (
                    <Text
                      className="font-ui text-sm text-error mt-2 mb-2"
                      accessibilityLiveRegion="polite"
                    >
                      {error}
                    </Text>
                  ) : null}
                  <View className="mt-4">
                    <Button
                      label={sending ? t("auth.sending") : t("auth.sendResetLink")}
                      onPress={handleSubmit}
                      loading={sending}
                    />
                    <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} className="mt-3" />
                  </View>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </TabletColumns>
    </SafeAreaView>
  );
}
