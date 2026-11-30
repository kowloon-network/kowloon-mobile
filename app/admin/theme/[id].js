// Edit an existing (non-built-in) theme, or delete it.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { AdminThemeForm } from "../../../src/components/admin/AdminThemeForm.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";

export default function EditAdminTheme() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const { t } = useTranslation();

  const [theme, setTheme] = useState(null);
  const [presets, setPresets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !id) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await client.themes.list();
      const themes = res?.themes ?? [];
      const found = themes.find((th) => th.id === String(id));
      if (!found) {
        setLoadError(t("adminContent.themes.notFound"));
      } else {
        setTheme(found);
        setPresets({
          light: themes.find((th) => th.id === "kowloon-light"),
          dark: themes.find((th) => th.id === "kowloon-dark"),
        });
      }
    } catch (e) {
      setLoadError(e?.message || t("adminContent.themes.couldNotLoadOne"));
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
      await client.themes.update(String(id), values);
      router.back();
    } catch (e) {
      setError(e?.message || t("adminContent.couldNotSaveChanges"));
      setSubmitting(false);
    }
  }

  function handleDelete() {
    Alert.alert(t("adminContent.themes.confirmDelete"), t("adminContent.themes.permanentlyRemoved", { name: theme?.name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.themes.delete(String(id));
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
        title={t("adminContent.themes.editTheme")}
        right={theme ? <HeaderButton label={t("common.delete")} onPress={handleDelete} /> : null}
      />

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator />
        </View>
      ) : loadError ? (
        <View className="px-6 py-20 items-center">
          <Text className="font-ui text-sm text-error text-center">{loadError}</Text>
        </View>
      ) : (
        <AdminThemeForm
          mode="edit"
          initialValues={theme}
          presets={presets}
          submitting={submitting}
          error={error}
          onSubmit={handleSubmit}
          onCancel={() => router.back()}
        />
      )}
    </SafeAreaView>
  );
}
