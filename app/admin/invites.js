// Admin invites -- the list: share/copy each link, show its QR, deactivate.
// New invites are created on their own screen (app/admin/invite/new.js).

import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AppHeader, HeaderButton } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { InviteCard } from "../../src/components/admin/InviteCard.jsx";

export default function AdminInvites() {
  const { t } = useTranslation();
  const client = useActiveClient();
  const router = useRouter();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.admin.getInvites({});
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("admin.noAdminAccess")
            : e?.message || t("admin.invites.couldntLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, t]
  );

  // Reload on every visit, so an invite made on the New screen shows up.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  function onDeactivate(invite) {
    Alert.alert(t("admin.invites.deactivateTitle"), t("admin.invites.deactivateMsg"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("admin.deactivate"),
        style: "destructive",
        onPress: async () => {
          try {
            await client.admin.deleteInvite({ inviteId: invite.id });
            setItems((arr) =>
              arr.map((i) => (i.id === invite.id ? { ...i, active: false } : i))
            );
          } catch (e) {
            Alert.alert(t("admin.invites.couldntDeactivate"), e?.message || t("admin.pleaseTryAgain"));
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("admin.invites.title")}
        right={<HeaderButton label={t("admin.new")} onPress={() => router.push("/admin/invite/new")} />}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} />}
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <Text className="font-ui text-sm text-error px-5 py-6">{error}</Text>
        ) : items.length === 0 ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-base text-base-content/70 text-center mb-1">{t("admin.invites.empty")}</Text>
            <Text className="font-ui text-sm text-base-content/45 text-center leading-6">
              {t("admin.invites.emptyHint")}
            </Text>
          </View>
        ) : (
          items.map((invite) => (
            <InviteCard key={invite.id} invite={invite} onDeactivate={onDeactivate} />
          ))
        )}
      </ScrollView>

    </SafeAreaView>
  );
}
