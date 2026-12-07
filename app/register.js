// Register a new Kowloon account.
//
// Flow:
//   Stage 1 -- enter server domain and invite code (or arrive prefilled via
//             QR scan / invite link, in which case the code is locked).
//             Kowloon has no server-wide open-signup switch -- every server
//             requires an invite, so the code sits right under the server to
//             make that obvious up front. Fetch GET / to confirm the server
//             exists, get its name + community rules.
//   Stage 2 -- server info card unfolds: username, email, password, confirm.
//             Every community rule gets its own checkbox; all must be ticked
//             to submit. The stage-1 invite code goes with the register call.
//   Submit  — POST /register via @kowloon/client. If the server enables
//             email verification it returns `{ requiresVerification: true }`;
//             otherwise we get `{ token, user }` and auto-log-in straight to
//             the feed.

import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch } from "react-redux";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { openExternalUrl } from "../src/lib/parseKowloonUrl.js";
import { trustedServerUrl } from "../src/lib/inviteUrl.js";
import { SafeAreaView } from "react-native-safe-area-context";
import { Trans, useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Field } from "../src/components/ui/Field.jsx";
import { Checkbox } from "../src/components/ui/Checkbox.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import {
  isValidDomain,
  inferBaseUrl,
  domainFromUrl,
} from "../src/lib/identity.js";
import { ensureClient, forgetClient } from "../src/lib/client.js";
import { purgeAccountStorage, rootStorage } from "../src/lib/storage.js";
import { addAccountAndPersist } from "../src/state/accountsSlice.js";
import { TabletColumns } from "../src/components/layout/TabletColumns.jsx";

const BANNER_KEY = "kowloon_discover_welcomed";

// Rules are stored as Markdown; the only markup they use is **bold** for the
// rule's title. Render that, rather than showing the asterisks.
function renderRuleText(text = "") {
  return String(text)
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) =>
      i % 2 ? (
        <Text key={i} className="font-bold">
          {part}
        </Text>
      ) : (
        part
      )
    );
}

export default function Register() {
  const router = useRouter();
  const dispatch = useDispatch();
  const params = useLocalSearchParams();
  const { t } = useTranslation();

  // Stage 1 — server selection
  const [domain, setDomain] = useState(
    typeof params.server === "string" ? params.server : ""
  );
  // Deep links can reach this route directly (kowloon://register?...), so the
  // serverUrl param is re-checked here, not just in parseInviteUrl: it must
  // match the displayed server or it's ignored (see trustedServerUrl).
  const [override, setOverride] = useState(
    typeof params.serverUrl === "string"
      ? trustedServerUrl(params.server, params.serverUrl)
      : ""
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [serverInfo, setServerInfo] = useState(null);
  const [serverFetching, setServerFetching] = useState(false);
  const [serverError, setServerError] = useState(null);

  // Stage 2 — registration form
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [inviteCode, setInviteCode] = useState(
    typeof params.inviteCode === "string" ? params.inviteCode : ""
  );
  // A code that came in an invite link / QR is not for editing.
  const inviteLocked =
    typeof params.inviteCode === "string" && params.inviteCode.trim() !== "";
  const [acknowledged, setAcknowledged] = useState({}); // ruleId -> bool
  const [acceptTerms, setAcceptTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Read errors aloud on iOS; Android hears them via accessibilityLiveRegion.
  useEffect(() => {
    const msg = error || serverError;
    if (msg && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(msg);
  }, [error, serverError]);

  // Auto-fetch server info if we arrived with a prefilled server param.
  useEffect(() => {
    if (typeof params.server === "string" && params.server && !serverInfo) {
      void fetchServerInfo(params.server, override);
    }
    // We only want this to run on mount when params are present.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const baseUrl = useMemo(() => {
    const cleanOverride = override.trim();
    if (cleanOverride) {
      return /^https?:\/\//i.test(cleanOverride)
        ? cleanOverride.replace(/\/$/, "")
        : inferBaseUrl(domainFromUrl(cleanOverride) || cleanOverride);
    }
    return inferBaseUrl(domain.trim());
  }, [domain, override]);

  const rules = serverInfo?.settings?.rules || [];
  const allRulesAcknowledged =
    rules.length === 0 || rules.every((r) => !!acknowledged[r.id]);

  async function fetchServerInfo(d, o) {
    const cleanDomain = (d || domain).trim().toLowerCase();
    if (!cleanDomain) {
      setServerError(t("auth.enterServerDomain"));
      return;
    }
    if (!isValidDomain(cleanDomain)) {
      setServerError(t("auth.invalidDomain"));
      return;
    }
    const cleanOverride = (o ?? override).trim();
    const url = cleanOverride
      ? /^https?:\/\//i.test(cleanOverride)
        ? cleanOverride.replace(/\/$/, "")
        : inferBaseUrl(domainFromUrl(cleanOverride) || cleanOverride)
      : inferBaseUrl(cleanDomain);

    setServerError(null);
    setServerFetching(true);
    setServerInfo(null);
    setAcknowledged({});
    try {
      // Must ask for JSON explicitly: the server root content-negotiates, and
      // without this header it returns the SPA landing HTML (frontend enabled),
      // which fails to parse ("Unexpected character: <").
      const res = await fetch(`${url}/`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(t("auth.serverReturned", { status: res.status }));
      const info = await res.json();
      if (info?.type !== "Service") {
        throw new Error(t("auth.notKowloonServer"));
      }
      setServerInfo(info);
    } catch (e) {
      // fetch() itself throwing (no response at all) is a TypeError whose
      // message varies by platform -- "Failed to fetch" (Chrome), "Load
      // failed" (Safari), "Network request failed" (RN). Never show those raw.
      const unreachable =
        e?.name === "TypeError" ||
        /network|failed to fetch|load failed/i.test(e?.message || "");
      setServerError(
        unreachable
          ? t("auth.serverUnreachable")
          : e?.message || t("auth.couldNotReachThatServer")
      );
    } finally {
      setServerFetching(false);
    }
  }

  async function handleRegister() {
    setError(null);
    if (!username.trim()) return setError(t("auth.chooseUsername"));
    // Same rule as the server and the website (2026-11-29 audit: the app
    // let through capitals and hyphens the server then refused).
    if (!/^[a-z0-9_]{2,32}$/.test(username.trim())) {
      return setError(t("auth.usernameRule"));
    }
    if (!password) return setError(t("auth.pickPassword"));
    if (password !== confirm) return setError(t("auth.passwordMismatch"));
    if (!inviteCode.trim()) {
      return setError(t("auth.inviteCodeRequired"));
    }
    if (!allRulesAcknowledged) {
      return setError(t("auth.tickEveryRule"));
    }
    if (!acceptTerms) {
      return setError(t("auth.acceptTermsToContinue"));
    }

    const cleanDomain = domain.trim().toLowerCase();
    const accountId = `@${username.trim()}@${cleanDomain}`;

    const provisionalAccount = {
      id: accountId,
      username: username.trim(),
      server: cleanDomain,
      baseUrl,
    };

    setSubmitting(true);
    try {
      const client = ensureClient(provisionalAccount);
      const result = await client.auth.register({
        username: username.trim(),
        password,
        email: email.trim() || undefined,
        inviteCode: inviteCode.trim() || undefined,
        acknowledgedRules: rules.map((r) => r.id),
        acceptTerms,
      });

      if (result?.requiresVerification) {
        // Server is holding the account until email verification completes.
        // Tear the (empty) client down and route to a holding screen.
        forgetClient(accountId);
        await purgeAccountStorage(accountId).catch(() => {});
        router.replace({
          pathname: "/verify-email",
          params: { email: email.trim(), server: cleanDomain },
        });
        return;
      }

      if (!result?.token || !result?.user) {
        throw new Error(t("auth.noSessionToken"));
      }

      const account = {
        ...provisionalAccount,
        profile: result.user.profile || null,
        serverName: serverInfo?.name || undefined,
        addedAt: new Date().toISOString(),
      };

      await dispatch(addAccountAndPersist(account));
      await rootStorage.setItem(BANNER_KEY, "1");
      router.replace("/get-started");
    } catch (e) {
      forgetClient(accountId);
      await purgeAccountStorage(accountId).catch(() => {});
      const msg =
        e?.name === "NetworkError"
          ? t("auth.serverUnreachable")
          : e?.response?.data?.error || e?.message || t("auth.registrationFailed");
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
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View className="px-6 pt-10">
            <Eyebrow>{t("auth.register")}</Eyebrow>
            <Heading className="text-4xl mt-2 mb-2 leading-tight">
              {t("auth.joinServerTitle")}
            </Heading>
            <Text className="font-ui text-base text-base-content/70 leading-6 mb-6">
              {t("auth.joinServerBody")}
            </Text>

            <Field
              label={t("auth.serverDomain")}
              value={domain}
              onChangeText={setDomain}
              placeholder={t("auth.serverDomainPlaceholder")}
              autoCapitalize="none"
              keyboardType="url"
            />

            {/* Right under the server, always required -- every Kowloon
                server requires an invite. Shown in the error slot (red)
                rather than the calm hint slot whenever it's empty, so a
                visitor who followed a bare link rather than an invite link
                sees immediately that this field isn't optional. Locked when
                the code arrived in an invite link / QR. */}
            <Field
              label={t("auth.inviteCode")}
              value={inviteCode}
              onChangeText={setInviteCode}
              autoCapitalize="none"
              editable={!inviteLocked}
              placeholder={t("auth.inviteCodePastePlaceholder")}
              hint={inviteLocked ? t("auth.inviteCodeFromLink") : undefined}
              error={
                inviteCode
                  ? undefined
                  : t("auth.inviteCodeMissing")
              }
            />

            <Text
              onPress={() => setShowAdvanced((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: showAdvanced }}
              className="font-ui uppercase tracking-[0.2em] text-[11px] text-base-content/60 mb-3"
            >
              {showAdvanced ? t("auth.hideServerUrl") : t("auth.useDifferentServerUrl")}
            </Text>

            {showAdvanced ? (
              <Field
                label={t("auth.serverUrl")}
                value={override}
                onChangeText={setOverride}
                placeholder={t("auth.serverUrlExamplePlaceholder")}
                hint={t("auth.serverUrlHint")}
              />
            ) : null}

            {serverError ? (
              <Text
                className="font-ui text-sm text-error mt-1 mb-2"
                accessibilityLiveRegion="polite"
              >
                {serverError}
              </Text>
            ) : null}

            {!serverInfo ? (
              <View className="mt-1">
                <Button
                  label={serverFetching ? t("auth.checking") : t("common.continue")}
                  onPress={() => fetchServerInfo(domain, override)}
                  loading={serverFetching}
                />
                <Button
                  label={t("common.back")}
                  variant="ghost"
                  onPress={() => router.back()}
                  className="mt-3"
                />
              </View>
            ) : (
              <>
                <View className="  bg-base-100 p-4 mt-4 mb-6">
                  <Eyebrow className="mb-1">{t("auth.server")}</Eyebrow>
                  <Heading className="text-2xl leading-tight">
                    {serverInfo.name}
                  </Heading>
                  {serverInfo.subtitle ? (
                    <Text className="font-ui text-sm text-base-content/70 mt-1">
                      {serverInfo.subtitle}
                    </Text>
                  ) : null}
                  <Text className="font-ui text-xs text-base-content/50 mt-2">
                    {baseUrl}
                  </Text>
                </View>

                <Field
                  label={t("auth.username")}
                  value={username}
                  onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                  placeholder={t("auth.usernameHandlePlaceholder")}
                  autoCapitalize="none"
                  hint={t("auth.usernamePattern")}
                />
                <Field
                  label={t("auth.email")}
                  value={email}
                  onChangeText={setEmail}
                  placeholder={t("common.optional")}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  hint={t("auth.emailHint")}
                />
                <Field
                  label={t("auth.password")}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder={t("auth.passwordPlaceholder")}
                />
                <Field
                  label={t("auth.confirmPassword")}
                  value={confirm}
                  onChangeText={setConfirm}
                  secureTextEntry
                  placeholder={t("auth.passwordPlaceholder")}
                />

                {rules.length > 0 ? (
                  <View className="mt-2 mb-4">
                    <Eyebrow className="mb-2">{t("auth.communityRules")}</Eyebrow>
                    <Text className="font-ui text-sm text-base-content/70 mb-3 leading-5">
                      {t("auth.communityRulesIntro")}
                    </Text>
                    <View className="  bg-base-100 px-3 py-1">
                      {rules.map((r) => (
                        <Checkbox
                          key={r.id}
                          checked={!!acknowledged[r.id]}
                          onToggle={() =>
                            setAcknowledged((prev) => ({
                              ...prev,
                              [r.id]: !prev[r.id],
                            }))
                          }
                          label={renderRuleText(r.text)}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* Legal agreement -- distinct from the community rules above.
                    Those are behavioural; this is the agreement with the
                    server operator, and the server records it
                    (User.acceptedTerms). Opens the server's own hosted pages. */}
                <View className="mt-2 mb-4">
                  <Eyebrow className="mb-2">{t("auth.terms")}</Eyebrow>
                  <View className="  bg-base-100 px-3 py-1">
                    <Checkbox
                      checked={acceptTerms}
                      onToggle={() => setAcceptTerms((v) => !v)}
                      label={
                        <Trans
                          i18nKey="auth.acceptTerms"
                          components={{ terms: <Text />, privacy: <Text /> }}
                        />
                      }
                    />
                  </View>
                  <View className="flex-row mt-2" style={{ gap: 16 }}>
                    <Text
                      onPress={() =>
                        openExternalUrl(
                          `https://${domain.trim().toLowerCase()}/pages/terms`
                        )
                      }
                      accessibilityRole="link"
                      className="font-ui text-xs uppercase tracking-[0.14em] text-primary"
                    >
                      {t("auth.termsOfService")}
                    </Text>
                    <Text
                      onPress={() =>
                        openExternalUrl(
                          `https://${domain.trim().toLowerCase()}/pages/privacy`
                        )
                      }
                      accessibilityRole="link"
                      className="font-ui text-xs uppercase tracking-[0.14em] text-primary"
                    >
                      {t("auth.privacyPolicy")}
                    </Text>
                  </View>
                </View>

                {error ? (
                  <Text
                    className="font-ui text-sm text-error mt-2 mb-2"
                    accessibilityLiveRegion="polite"
                  >
                    {error}
                  </Text>
                ) : null}

                <View className="mt-3">
                  <Button
                    label={submitting ? t("auth.creatingAccount") : t("auth.createAccount")}
                    onPress={handleRegister}
                    loading={submitting}
                    // Never disabled: with 9+ rules on a scrolling page a
                    // missed tick left a silently dead button (App Review
                    // recording, 2026-12-04). handleRegister names what's
                    // missing instead.
                  />
                  <Button
                    label={t("auth.pickDifferentServer")}
                    variant="ghost"
                    onPress={() => {
                      setServerInfo(null);
                      setAcknowledged({});
                      setError(null);
                    }}
                    className="mt-3"
                  />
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
