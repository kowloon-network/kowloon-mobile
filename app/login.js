// Log in to an existing Kowloon account.
//
// Flow:
//   1. User enters "@user@domain" + password (and optional server URL override
//      for local dev where HTTPS isn't available).
//   2. Parse the ID → derive baseUrl from the domain (or the override).
//   3. Hit POST /auth/login via an ephemeral KowloonClient. On success,
//      register the account in Redux + persist, then redirect to the feed.

import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { useDispatch } from "react-redux";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Field } from "../src/components/ui/Field.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import { parseKowloonId, inferBaseUrl, domainFromUrl } from "../src/lib/identity.js";
import { makeEphemeralClient, adoptSession } from "../src/lib/client.js";
import { addAccountAndPersist } from "../src/state/accountsSlice.js";
import { TabletColumns } from "../src/components/layout/TabletColumns.jsx";

export default function Login() {
  const router = useRouter();
  const dispatch = useDispatch();
  const { t } = useTranslation();

  const [kowloonId, setKowloonId] = useState("");
  const [password, setPassword] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [serverOverride, setServerOverride] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Read errors aloud on iOS; Android hears them via accessibilityLiveRegion.
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(error);
  }, [error]);

  async function handleSubmit() {
    setError(null);
    const parsed = parseKowloonId(kowloonId);
    if (!parsed) {
      setError(t("auth.enterKowloonId"));
      return;
    }
    if (!password) {
      setError(t("auth.passwordRequired"));
      return;
    }

    const override = serverOverride.trim();
    const baseUrl = override
      ? /^https?:\/\//i.test(override)
        ? override.replace(/\/$/, "")
        : inferBaseUrl(domainFromUrl(override) || override)
      : inferBaseUrl(parsed.domain);

    const provisionalAccount = {
      id: parsed.id,
      username: parsed.username,
      server: parsed.domain,
      baseUrl,
    };

    setSubmitting(true);
    try {
      // Ephemeral, in-memory client: re-adding an existing account must not
      // touch its live client/storage. A cached client would send the live
      // token (a 401 then fires onUnauthorized and signs that account out),
      // and would keep a stale baseUrl if the server URL was corrected.
      const loginClient = makeEphemeralClient(baseUrl);
      const result = await loginClient.auth.login({
        id: parsed.id,
        password,
      });

      if (!result?.token || !result?.user) {
        throw new Error(t("auth.noSessionToken"));
      }

      const account = {
        ...provisionalAccount,
        profile: result.user.profile || null,
        addedAt: new Date().toISOString(),
      };

      // Only now, on success, move the session onto the real per-account
      // client (persists the token to its namespaced secure storage).
      await adoptSession(account, result.token, result.user);
      await dispatch(addAccountAndPersist(account));
      router.replace("/feed");
    } catch (e) {
      // Nothing to clean up: the failed attempt only touched the ephemeral
      // client, so an already-signed-in account keeps its session.
      // Only call it a credentials problem on an actual 401. A server blip (5xx,
      // e.g. mid-deploy) or a network failure must NOT read as "wrong password" —
      // that sends people chasing a password that's actually fine.
      const status = e?.statusCode;
      let msg;
      if (status === 401) {
        msg = t("auth.wrongCredentials");
      } else if (status === 403) {
        msg = e?.message || t("auth.cannotSignIn");
      } else if (e?.name === "NetworkError") {
        msg = t("auth.serverUnreachable");
      } else if (typeof status === "number" && status >= 500) {
        msg = t("auth.serverProblem");
      } else {
        msg = e?.message || t("auth.loginFailed");
      }
      setError(String(msg));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100">
      <TabletColumns sidebar={false}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-1 px-6 pt-10 pb-8">
            <Eyebrow>{t("auth.signIn")}</Eyebrow>
            <Heading className="text-4xl mt-2 mb-6 leading-tight">
              {t("auth.loginHeading")}
            </Heading>

            <Field
              label={t("auth.kowloonId")}
              value={kowloonId}
              onChangeText={setKowloonId}
              placeholder={t("auth.kowloonIdPlaceholder")}
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Field
              label={t("auth.password")}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder={t("auth.passwordPlaceholder")}
            />

            <Pressable
              onPress={() =>
                router.push(
                  kowloonId.trim()
                    ? `/forgot-password?id=${encodeURIComponent(kowloonId.trim())}`
                    : "/forgot-password"
                )
              }
              className="mb-4 -mt-1"
              hitSlop={6}
              accessibilityRole="button"
            >
              <Text className="font-ui uppercase tracking-[0.2em] text-[11px] text-base-content/60">
                {t("auth.forgotYourPassword")}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setShowAdvanced((v) => !v)}
              className="mb-4"
              accessibilityRole="button"
              accessibilityState={{ expanded: showAdvanced }}
            >
              <Text className="font-ui uppercase tracking-[0.2em] text-[11px] text-base-content/60">
                {showAdvanced ? t("auth.hideServerUrl") : t("auth.useDifferentServerUrl")}
              </Text>
            </Pressable>

            {showAdvanced ? (
              <Field
                label={t("auth.serverUrl")}
                value={serverOverride}
                onChangeText={setServerOverride}
                placeholder={t("auth.serverUrlExamplePlaceholder")}
                hint={t("auth.serverUrlHint")}
              />
            ) : null}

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
                label={submitting ? t("auth.signingIn") : t("auth.signIn")}
                onPress={handleSubmit}
                loading={submitting}
              />
              <Button
                label={t("common.back")}
                variant="ghost"
                onPress={() => router.back()}
                className="mt-3"
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      </TabletColumns>
    </SafeAreaView>
  );
}
