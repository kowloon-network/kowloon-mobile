// Edit a server-owned group (or delete it). 403s if the group wasn't
// created by this server.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { AdminGroupForm } from "../../../src/components/admin/AdminGroupForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { uploadFile } from "../../../src/lib/uploadFile.js";

function serverDomainOf(client) {
  return (client?.http?.baseUrl || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
}

export default function EditAdminGroup() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const { t } = useTranslation();

  const [group, setGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await client.admin.getGroup({ groupId: String(id) });
      setGroup(res?.group || res?.item || res || null);
    } catch (e) {
      setLoadError(e?.message || t("adminContent.groups.couldNotLoadOne"));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit({ name, summary, rsvpPolicy, to, iconAsset, iconUrl }) {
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

      await client.admin.updateGroup({
        groupId: String(id),
        updates: { name, summary, rsvpPolicy, icon, to },
      });
      router.back();
    } catch (e) {
      setError(
        e?.status === 403 || e?.statusCode === 403
          ? t("adminContent.groups.onlyServer")
          : e?.message || t("adminContent.couldNotSaveChanges")
      );
      setSubmitting(false);
    }
  }

  function handleDelete() {
    Alert.alert(t("adminContent.groups.confirmDelete"), t("adminContent.restorableLater"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.admin.deleteGroup({ groupId: String(id) });
            router.back();
          } catch (e) {
            Alert.alert(t("adminContent.couldNotDelete"), e?.message || t("adminContent.tryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.groups.editGroup")}
        right={group ? <HeaderButton label={t("common.delete")} onPress={handleDelete} /> : null}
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
      ) : group ? (
        <AdminGroupForm
          mode="edit"
          initialValues={group}
          serverDomain={serverDomainOf(client)}
          submitting={submitting}
          error={error}
          onSubmit={handleSubmit}
          onCancel={() => router.back()}
        />
      ) : null}
    </SafeAreaView>
  );
}
