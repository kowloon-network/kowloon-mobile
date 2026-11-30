// Settings index.
// Accounts section: switch between accounts, add another, sign out per account.
// This Account section: profile and typography for whoever is active.

import { useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../src/components/posts/Avatar.jsx";
import { Button } from "../../src/components/ui/Button.jsx";
import { Eyebrow, Heading } from "../../src/components/ui/Heading.jsx";
import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { SegmentedControl } from "../../src/components/ui/SegmentedControl.jsx";
import { useTheme } from "../../src/lib/ThemeContext.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import {
  selectAccounts,
  selectActiveId,
  signOutAccount,
  setActiveAndPersist,
} from "../../src/state/accountsSlice.js";
import { dirStyle } from "../../src/lib/textDirection.js";
import { FORWARD_GLYPH, FORWARD_STYLE } from "../../src/lib/direction.js";
function SectionLabel({ children }) {
  return (
    <Text
      className="font-ui text-[10px] font-semibold tracking-[0.12em] uppercase text-base-content/40 mb-2"
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

function NavRow({ label, hint, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      className="  bg-base-100 px-4 py-4 mb-3 flex-row items-center justify-between"
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
    >
      <View className="flex-1">
        <Text className="font-ui text-lg text-base-content">{label}</Text>
        {hint ? (
          <Text className="font-ui text-xs text-base-content/50 mt-0.5">
            {hint}
          </Text>
        ) : null}
      </View>
      <Text className="font-ui text-2xl text-base-content/40" style={FORWARD_STYLE}>{FORWARD_GLYPH}</Text>
    </Pressable>
  );
}

function AccountRow({ account, isActive, onSwitch, onSignOut }) {
  const { t } = useTranslation();
  const displayName = account.profile?.name || account.username;
  const actor = {
    name: account.profile?.name || account.username,
    icon: account.profile?.icon,
  };

  return (
    <Pressable
      onPress={isActive ? undefined : onSwitch}
      className={`flex-row items-center px-4 py-3 mb-2  ${
        isActive
          ? " bg-base-content"
          : " bg-base-100"
      }`}
      android_ripple={isActive ? undefined : { color: "rgba(0,0,0,0.05)" }}
      // Not one grouped element: the sign-out button inside must stay
      // reachable by screen readers.
      accessible={false}
    >
      <Avatar actor={actor} size={36} baseUrl={account.baseUrl} />

      <View className="flex-1 ms-3">
        <Text
          className={`font-ui text-sm font-semibold ${
            isActive ? "text-base-100" : "text-base-content"
          }`}
          style={dirStyle(account.profile?.name || account.username)}
        >
          {account.profile?.name || account.username}
        </Text>
        <Text
          className={`font-ui text-xs ${
            isActive ? "text-base-100/70" : "text-base-content/50"
          }`}
          numberOfLines={1}
        >
          {account.id}
        </Text>
      </View>

      {isActive ? (
        <Text className="font-ui text-xs text-base-100/60 me-3 uppercase tracking-widest">
          {t("settings.active")}
        </Text>
      ) : null}

      <Pressable
        onPress={onSignOut}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t("settings.a11y.signOutAccount", { name: displayName })}
        className={`w-7 h-7 items-center justify-center  ${
          isActive ? "" : ""
        }`}
      >
        <Text
          className={`font-ui text-sm leading-none ${
            isActive ? "text-base-100/60" : "text-base-content/40"
          }`}
        >
          ×
        </Text>
      </Pressable>
    </Pressable>
  );
}

export default function Settings() {
  const router = useRouter();
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { pref: themePref, setPref: setThemePref } = useTheme();
  const activeId = useSelector(selectActiveId);
  const accounts = useSelector(selectAccounts);
  const client = useActiveClient();

  async function handleSignOut(accountId) {
    const wasActive = accountId === activeId;
    const willHaveAccounts = accounts.length > 1;
    await dispatch(signOutAccount(accountId));
    if (wasActive) {
      router.replace(willHaveAccounts ? "/feed" : "/welcome");
    }
  }

  async function handleSwitch(accountId) {
    await dispatch(setActiveAndPersist(accountId));
    router.replace("/feed");
  }

  function confirmSignOutEverywhere() {
    Alert.alert(
      t("settings.signOutEverywhereTitle"),
      t("settings.signOutEverywhereBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("settings.signOutOthers"),
          onPress: async () => {
            try {
              await client.auth.signOutEverywhere();
              Alert.alert(t("settings.signOutOthersDone"), t("settings.signOutOthersDoneBody"));
            } catch (e) {
              Alert.alert(t("profile.signOutEverywhereFailed"), e?.message || t("settings.tryAgain"));
            }
          },
        },
      ]
    );
  }

  function confirmDeleteAccount() {
    Alert.alert(
      t("settings.deleteAccountTitle"),
      t("settings.deleteAccountBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.continue"),
          style: "destructive",
          onPress: () => router.push("/settings/delete-account"),
        },
      ]
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right", "bottom"]}>
      <AppHeader back title={t("settings.title")} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View className="px-6 pt-6">
          {/* ── Accounts ── */}
          <SectionLabel>{t("settings.accounts")}</SectionLabel>
          {accounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              isActive={account.id === activeId}
              onSwitch={() => handleSwitch(account.id)}
              onSignOut={() => handleSignOut(account.id)}
            />
          ))}
          <Pressable
            onPress={() => router.push("/login")}
            className="  bg-base-100 px-4 py-3 mb-8 flex-row items-center gap-3"
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            accessibilityRole="button"
            accessibilityLabel={t("settings.addAnotherAccount")}
          >
            <View className="w-9 h-9   items-center justify-center">
              <Text className="font-ui text-xl text-base-content/40 leading-none">
                +
              </Text>
            </View>
            <Text className="font-ui text-sm text-base-content/60">
              {t("settings.addAnotherAccount")}
            </Text>
          </Pressable>

          {/* ── This Account ── */}
          <SectionLabel>{t("settings.thisAccount")}</SectionLabel>
          <NavRow
            label={t("settings.profile")}
            hint={t("settings.profileHint")}
            onPress={() => router.push("/settings/profile")}
          />
          <NavRow
            label={t("settings.preferences")}
            hint={t("settings.preferencesHint")}
            onPress={() => router.push("/settings/preferences")}
          />
          <NavRow
            label={t("settings.typography")}
            hint={t("settings.typographyHint")}
            onPress={() => router.push("/settings/typography")}
          />
          <NavRow
            label={t("profile.email")}
            hint={t("settings.emailHint")}
            onPress={() => router.push("/settings/email")}
          />
          <NavRow
            label={t("profile.password")}
            hint={t("settings.passwordHint")}
            onPress={() => router.push("/settings/password")}
          />
          <NavRow
            label={t("profile.signOutEverywhere")}
            hint={t("settings.signOutEverywhereHint")}
            onPress={confirmSignOutEverywhere}
          />
          <NavRow
            label={t("settings.downloadData")}
            hint={t("settings.downloadDataHint")}
            onPress={() => router.push("/settings/data")}
          />
          <Pressable
            onPress={confirmDeleteAccount}
            className="  bg-base-100 px-4 py-4 mb-3 flex-row items-center justify-between"
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            accessibilityRole="button"
            accessibilityLabel={t("settings.deleteAccount")}
            accessibilityHint={t("settings.deleteAccountHint")}
          >
            <View className="flex-1">
              <Text className="font-ui text-lg text-error">{t("settings.deleteAccount")}</Text>
              <Text className="font-ui text-xs text-base-content/40 mt-0.5">
                {t("settings.deleteAccountHint")}
              </Text>
            </View>
          </Pressable>
        </View>

        {/* ── Appearance (app-level, per device) ── */}
        <View className="px-6 mt-2">
          <SectionLabel>{t("profile.appearance")}</SectionLabel>
          <View className="bg-base-100 px-4 py-4 mb-3">
            <Text className="font-ui text-base text-base-content mb-3">{t("profile.theme")}</Text>
            <SegmentedControl
              options={[
                { value: "light", label: t("settings.themes.light") },
                { value: "dark", label: t("settings.themes.dark") },
                { value: "system", label: t("settings.themes.system") },
              ]}
              value={themePref}
              onChange={setThemePref}
            />
          </View>
        </View>

        {/* -- Legal and help. Terms/Privacy/Rules are the active account's
             server's own pages (each server writes its own); the app's
             privacy policy and support live on kowloon.network. -- */}
        <View className="px-6 mt-2">
          <SectionLabel>{t("settings.legal")}</SectionLabel>
          <NavRow
            label={t("settings.terms")}
            hint={t("settings.termsHint")}
            onPress={() => router.push("/pages/terms")}
          />
          <NavRow
            label={t("settings.privacy")}
            hint={t("settings.privacyHint")}
            onPress={() => router.push("/pages/privacy")}
          />
          <NavRow
            label={t("settings.rules")}
            hint={t("settings.rulesHint")}
            onPress={() => router.push("/pages/rules")}
          />
          <NavRow
            label={t("settings.appPrivacy")}
            hint={t("settings.appPrivacyHint")}
            onPress={() => Linking.openURL("https://kowloon.network/privacy").catch(() => {})}
          />
          <NavRow
            label={t("settings.help")}
            hint={t("settings.helpHint")}
            onPress={() => Linking.openURL("https://kowloon.network/support").catch(() => {})}
          />
        </View>

        <View className="px-6 mt-4">
          <Button label={t("common.done")} variant="ghost" onPress={() => router.back()} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
