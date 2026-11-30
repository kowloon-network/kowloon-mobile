// Holding screen shown after registering on a server that requires email
// verification. The server has accepted the account but won't issue a session
// token until the user clicks the link in their inbox.

import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Platform, AccessibilityInfo, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import { inferBaseUrl } from "../src/lib/identity.js";
import { makeEphemeralClient } from "../src/lib/client.js";

export default function VerifyEmail() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { t } = useTranslation();
  const email = typeof params.email === "string" ? params.email : "";
  const server = typeof params.server === "string" ? params.server : "";
  const [resend, setResend] = useState("idle"); // idle | sending | sent | failed

  // Read the resend result aloud on iOS; Android hears it via accessibilityLiveRegion.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    if (resend === "sent") AccessibilityInfo.announceForAccessibility(t("auth.verifyResent", { email }));
    if (resend === "failed") AccessibilityInfo.announceForAccessibility(t("auth.couldNotReachServerNamed", { server }));
  }, [resend, email, server, t]);

  // Didn't get it? Ask the server for a fresh link. Only possible when we
  // know both the address and the server (register.js passes them).
  async function resendLink() {
    setResend("sending");
    try {
      await makeEphemeralClient(inferBaseUrl(server)).auth.resendVerification({ email });
      setResend("sent");
    } catch {
      setResend("failed");
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100">
      <View className="flex-1 px-6 pt-10 pb-8 justify-between">
        <View>
          <Eyebrow>{t("auth.checkEmailTitle")}</Eyebrow>
          <Heading className="text-4xl mt-2 mb-4 leading-tight">
            {t("auth.almostThere")}
          </Heading>
          <Text className="font-ui text-base text-base-content/70 leading-6 mb-3">
            {email
              ? t("auth.verifySentTo", { email, server })
              : server
                ? t("auth.verifyOpenLinkFrom", { server })
                : t("auth.verifyOpenLink")}
          </Text>
          <Text className="font-ui text-sm text-base-content/50 leading-5">
            {t("auth.verifyThenSignIn")}
          </Text>
          {email && server ? (
            <View className="mt-6">
              {resend === "sent" ? (
                <Text
                  className="font-ui text-sm text-base-content/70"
                  accessibilityLiveRegion="polite"
                >
                  {t("auth.verifyResent", { email })}
                </Text>
              ) : (
                <Pressable
                  onPress={resendLink}
                  disabled={resend === "sending"}
                  hitSlop={8}
                  className="self-start"
                  accessibilityRole="button"
                  accessibilityState={{ disabled: resend === "sending" }}
                >
                  <Text className="font-ui text-sm text-primary">
                    {resend === "sending" ? t("auth.sending") : t("auth.verifySendAgain")}
                  </Text>
                </Pressable>
              )}
              {resend === "failed" ? (
                <Text
                  className="font-ui text-sm text-error mt-2"
                  accessibilityLiveRegion="polite"
                >
                  {t("auth.couldNotReachServerNamed", { server })}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
        <View>
          <Button label={t("auth.signIn")} onPress={() => router.replace("/login")} />
          <Button
            label={t("auth.backToStart")}
            variant="ghost"
            onPress={() => router.replace("/welcome")}
            className="mt-3"
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
