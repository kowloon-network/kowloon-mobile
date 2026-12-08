// Group moderation -- people blocked from a group, with Unblock.
//
// The owner, admins and moderators see this list (GET /groups/:id/blocked).
// Unblocking doesn't add anyone back; it only lets them ask to join again.

import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { selectActiveAccount } from "../../../src/state/accountsSlice.js";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { toast } from "../../../src/lib/toast.js";
import { useInk } from "../../../src/lib/useInk.js";
import { loadErrorMessage } from "../../../src/lib/notFound.js";

export default function BlockedFromGroup() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const { t } = useTranslation();
  const ink = useInk();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client || !id) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.feeds.getGroupBlocked({ groupId: String(id) });
        setItems(res?.blocked || []);
      } catch (e) {
        setError(
          e?.statusCode === 403 || e?.status === 403
            ? t("group.mod.blockedForbidden")
            : loadErrorMessage(e, t, { kind: "group", fallback: t("group.mod.blockedLoadFailed") })
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, id, t]
  );

  useEffect(() => {
    load();
  }, [load]);

  async function unblock(user) {
    if (busyId) return;
    setBusyId(user.id);
    try {
      await client.activities.unblockFromGroup({ groupId: String(id), userId: user.id });
      setItems((arr) => arr.filter((u) => u.id !== user.id));
      toast.success(t("group.mod.done.unblock", { name: user.name || user.id }));
    } catch (e) {
      toast.error(t("group.mod.unblockFailed"), { detail: e?.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("group.mod.blockedTitle")} />

      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-base text-error text-center mb-4">{error}</Text>
            <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : items.length === 0 ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-lg text-base-content/70 text-center mb-2">
              {t("group.mod.noBlocked")}
            </Text>
            <Text className="font-ui text-sm text-base-content/55 text-center leading-6">
              {t("group.mod.noBlockedHint")}
            </Text>
          </View>
        ) : (
          items.map((u) => (
            <View key={u.id} className="flex-row items-center px-5 py-3">
              <Avatar actor={u} size={40} baseUrl={account?.baseUrl} />
              <View className="flex-1 ms-3 min-w-0">
                <Text
                  className="font-ui text-sm font-bold text-base-content"
                  numberOfLines={1}
                  style={dirStyle(u.name || u.id)}
                >
                  {u.name || u.id}
                </Text>
                <Text className="font-ui text-xs text-base-content/55" numberOfLines={1}>
                  {u.id}
                </Text>
              </View>
              <Pressable
                onPress={() => unblock(u)}
                disabled={busyId === u.id}
                accessibilityRole="button"
                accessibilityLabel={t("group.a11y.unblock", { name: u.name || u.id })}
                accessibilityState={{ disabled: busyId === u.id, busy: busyId === u.id }}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                className="flex-row items-center px-3 py-2 ms-2"
              >
                {busyId === u.id ? (
                  <ActivityIndicator size="small" color={ink(0.6)} />
                ) : (
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
                    {t("group.mod.unblock")}
                  </Text>
                )}
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
