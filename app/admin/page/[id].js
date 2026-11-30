// Edit an existing server Page (or delete it).

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { PageForm } from "../../../src/components/admin/PageForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { useStaffRole } from "../../../src/lib/useIsAdmin.js";

function serverDomainOf(client) {
  return (client?.http?.baseUrl || "")
    .replace(/^https?:\/\//, "")
    .replace(/[/:].*$/, "");
}

export default function EditPage() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const { t } = useTranslation();
  const isMod = useStaffRole() === "mod"; // moderators edit, but don't delete

  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await client.admin.getPage({ pageId: String(id) });
      setPage(res?.page || res?.item || res || null);
    } catch (e) {
      setLoadError(e?.message || t("adminContent.pages.couldNotLoadOne"));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(values) {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await client.admin.updatePage({ pageId: String(id), updates: values });
      router.back();
    } catch (e) {
      setError(e?.message || t("adminContent.couldNotSaveChanges"));
      setSubmitting(false);
    }
  }

  function handleDelete() {
    Alert.alert(t("adminContent.pages.confirmDelete"), t("adminContent.restorableLater"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.admin.deletePage({ pageId: String(id) });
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
        title={t("adminContent.pages.editPage")}
        right={page && !isMod ? <HeaderButton label={t("common.delete")} onPress={handleDelete} /> : null}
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
      ) : page ? (
        <PageForm
          mode="edit"
          initialValues={page}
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
