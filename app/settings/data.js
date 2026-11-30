// Download your data.
//
// Asks the server for a zip of everything this account made (built in the
// background by the server's worker), shows progress, then opens the signed
// download link in the system browser, which saves the file. No native file
// handling needed, and big media exports never pass through the app.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../../src/components/ui/Button.jsx";
import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";

const formatSize = (bytes) => {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
};

const dateFmt = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long" }) : "";

export default function DownloadData() {
  const router = useRouter();
  const { t } = useTranslation();
  const client = useActiveClient();

  const [exp, setExp] = useState(undefined); // undefined = loading, null = none
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const building = exp && (exp.status === "pending" || exp.status === "running");

  const refresh = useCallback(() => {
    if (!client) return Promise.resolve();
    return client.auth.getDataExport().then(setExp).catch(() => setExp((e) => e ?? null));
  }, [client]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!building) return undefined;
    const timer = setInterval(refresh, 4000);
    return () => clearInterval(timer);
  }, [building, refresh]);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      setExp(await client.auth.requestDataExport());
    } catch (e) {
      setError(e?.message || t("profile.dataExportStartFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setError(null);
    try {
      // Fetch a fresh link: the one we hold is only good for an hour.
      const fresh = await client.auth.getDataExport();
      setExp(fresh);
      if (fresh?.downloadUrl) await Linking.openURL(fresh.downloadUrl);
    } catch (e) {
      setError(e?.message || t("profile.dataExportOpenFailed"));
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right", "bottom"]}>
      <AppHeader back title={t("settings.yourData")} />
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 24 }}>
        <Text className="font-ui text-base text-base-content/80 leading-6 mb-6">
          {t("profile.dataExportBody")}
        </Text>

        {exp === undefined ? <ActivityIndicator accessibilityLabel={t("common.loading")} /> : null}

        {building ? (
          <View className="flex-row items-center mb-4" accessibilityLiveRegion="polite">
            <ActivityIndicator />
            <Text className="font-ui text-sm text-base-content/60 ms-3">
              {exp.stage
                ? t("profile.dataExportBuildingStage", { stage: exp.stage })
                : t("profile.dataExportBuilding")}
            </Text>
          </View>
        ) : null}

        {exp?.status === "done" ? (
          <View className="bg-base-200 px-4 py-3 mb-4" style={{ borderStartWidth: 4 }}>
            <Text className="font-ui text-base text-base-content">
              {exp.sizeBytes
                ? t("settings.dataReadySize", { size: formatSize(exp.sizeBytes) })
                : t("settings.dataReady")}
            </Text>
            <Text className="font-ui text-xs text-base-content/60 mt-1">
              {t("profile.dataExportReady", {
                made: dateFmt(exp.readyAt),
                until: dateFmt(exp.expiresAt),
              })}
            </Text>
          </View>
        ) : null}

        {exp?.status === "failed" ? (
          <Text className="font-ui text-sm text-error mb-4">
            {exp.error
              ? t("profile.dataExportFailedDetail", { error: exp.error })
              : t("profile.dataExportFailed")}
          </Text>
        ) : null}
      </ScrollView>

      <View className="px-6 pt-3 pb-2 bg-base-100">
        {error ? <Text className="font-ui text-sm text-error mb-3">{error}</Text> : null}
        {exp?.status === "done" ? (
          <Pressable
            onPress={download}
            className="bg-primary items-center justify-center h-12 mb-3"
            android_ripple={{ color: "rgba(255,255,255,0.15)" }}
            accessibilityRole="button"
          >
            <Text className="font-ui uppercase tracking-[0.14em] text-sm text-primary-content">
              {t("profile.dataExportDownload")}
            </Text>
          </Pressable>
        ) : null}
        {!building && exp !== undefined ? (
          <Pressable
            onPress={busy ? undefined : start}
            disabled={busy}
            className={`${exp?.status === "done" ? "border border-base-content/30" : "bg-primary"} items-center justify-center h-12 mb-3`}
            style={{ opacity: busy ? 0.5 : 1 }}
            accessibilityRole="button"
            accessibilityLabel={
              exp?.status === "done" ? t("profile.dataExportAgain") : t("profile.dataExportStart")
            }
            accessibilityState={{ disabled: busy, busy }}
          >
            {busy ? (
              <ActivityIndicator />
            ) : (
              <Text
                className={`font-ui uppercase tracking-[0.14em] text-sm ${exp?.status === "done" ? "text-base-content" : "text-primary-content"}`}
              >
                {exp?.status === "done" ? t("profile.dataExportAgain") : t("profile.dataExportStart")}
              </Text>
            )}
          </Pressable>
        ) : null}
        <Button label={t("common.done")} variant="ghost" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}
