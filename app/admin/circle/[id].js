// Edit a server-owned circle (or delete it). 403s if the circle wasn't
// created by this server (user-owned circles aren't editable here).

import { useCallback, useEffect, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { AdminCircleForm } from "../../../src/components/admin/AdminCircleForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { uploadFile } from "../../../src/lib/uploadFile.js";
import { useStaffRole } from "../../../src/lib/useIsAdmin.js";

function serverDomainOf(client) {
  return (client?.http?.baseUrl || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
}

export default function EditAdminCircle() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const { t } = useTranslation();
  const isMod = useStaffRole() === "mod"; // moderators edit, but don't delete

  const [circle, setCircle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await client.admin.getCircle({ circleId: String(id) });
      setCircle(res?.circle || res?.item || res || null);
    } catch (e) {
      setLoadError(e?.message || t("adminContent.circles.couldNotLoadOne"));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit({ name, summary, to, iconAsset, iconUrl }) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      let icon = iconUrl;
      if (iconAsset?.uri) {
        const up = await uploadFile(client, {
          uri: iconAsset.uri,
          name: iconAsset.name,
          mimeType: iconAsset.mimeType,
          to,
          generateThumbnail: true,
        });
        icon = up?.file?.url;
      }

      await client.admin.updateCircle({
        circleId: String(id),
        updates: { name, summary, icon, to },
      });
      router.back();
    } catch (e) {
      setError(
        e?.status === 403 || e?.statusCode === 403
          ? t("adminContent.circles.onlyServer")
          : e?.message || t("adminContent.couldNotSaveChanges")
      );
      setSubmitting(false);
    }
  }

  function handleDelete() {
    Alert.alert(t("adminContent.circles.confirmDelete"), t("adminContent.restorableLater"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.admin.deleteCircle({ circleId: String(id) });
            router.back();
          } catch (e) {
            Alert.alert(
              t("adminContent.couldNotDelete"),
              e?.status === 403 || e?.statusCode === 403
                ? t("adminContent.circles.onlyServerDelete")
                : e?.message || t("adminContent.tryAgain")
            );
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.circles.editCircle")}
        right={circle && !isMod ? <HeaderButton label={t("common.delete")} onPress={handleDelete} /> : null}
      />

      {loading ? (
        <View className="py-20 items-center">
          <ActivityIndicator />
        </View>
      ) : loadError ? (
        <View className="py-20 items-center px-6">
          <Text className="font-ui text-base text-error text-center mb-4">{loadError}</Text>
          <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
        </View>
      ) : circle ? (
        <>
        <Pressable
          onPress={() => router.push(`/circle/${encodeURIComponent(String(circle.id))}`)}
          accessibilityRole="link"
          className="px-5 pt-4"
        >
          <Text className="font-ui text-sm text-base-content/60">
            <Trans
              i18nKey="adminContent.circles.membersLink"
              count={circle.memberCount ?? circle.members?.length ?? 0}
              components={{ link: <Text className="text-primary" /> }}
            />
          </Text>
        </Pressable>
        <AdminCircleForm
          mode="edit"
          initialValues={circle}
          serverDomain={serverDomainOf(client)}
          submitting={submitting}
          error={error}
          onSubmit={handleSubmit}
          onCancel={() => router.back()}
        />
        </>
      ) : null}
    </SafeAreaView>
  );
}
