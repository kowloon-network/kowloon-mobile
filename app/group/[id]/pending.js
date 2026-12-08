// Group moderation — pending join requests.
//
// The owner, admins and moderators approve or reject join requests here. The list comes
// from GET /groups/:id/pending (an admins-only endpoint we exposed on the
// server). Approve fires an Add activity; Reject fires a Reject activity.

import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, X } from "lucide-react-native";

import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { selectActiveAccount } from "../../../src/state/accountsSlice.js";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { loadErrorMessage } from "../../../src/lib/notFound.js";
export default function PendingRequests() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const { t } = useTranslation();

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
        const res = await client.feeds.http.get(
          `/groups/${encodeURIComponent(String(id))}/pending`
        );
        setItems(res?.pending || []);
      } catch (e) {
        // 403 here means "you're not an admin of this group" — surface plainly.
        setError(
          e?.statusCode === 403 || e?.status === 403
            ? t("group.pendingForbidden")
            : loadErrorMessage(e, t, { kind: "group", fallback: t("group.pendingLoadFailed") })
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

  async function approve(userId) {
    if (busyId) return;
    setBusyId(userId);
    try {
      await client.activities.approveJoinRequest({
        groupId: String(id),
        userId,
      });
      setItems((arr) => arr.filter((u) => u.id !== userId));
    } catch (e) {
      Alert.alert(t("group.approveFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  function confirmReject(user) {
    Alert.alert(
      t("group.rejectTitle"),
      t("group.rejectBody", { name: user.name || user.id }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("group.reject"),
          style: "destructive",
          onPress: () => reject(user.id),
        },
      ]
    );
  }

  async function reject(userId) {
    if (busyId) return;
    setBusyId(userId);
    try {
      await client.activities.rejectJoinRequest({
        groupId: String(id),
        userId,
      });
      setItems((arr) => arr.filter((u) => u.id !== userId));
    } catch (e) {
      Alert.alert(t("group.rejectFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("group.pendingRequests")} />

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load({ isRefresh: true })}
          />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-base text-error text-center mb-4">
              {error}
            </Text>
            <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : items.length === 0 ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-lg text-base-content/70 text-center mb-2">
              {t("group.noPending")}
            </Text>
            <Text className="font-ui text-sm text-base-content/55 text-center leading-6">
              {t("group.noPendingHint")}
            </Text>
          </View>
        ) : (
          items.map((u) => (
            <View
              key={u.id}
              className="flex-row items-center px-5 py-3  "
            >
              <Avatar actor={u} size={40} baseUrl={account?.baseUrl} />
              <View className="flex-1 ms-3 min-w-0">
                <Text
                  className="font-ui text-sm font-bold text-base-content"
                  numberOfLines={1}
                  style={dirStyle(u.name || u.id)}
                >
                  {u.name || u.id}
                </Text>
                <Text
                  className="font-ui text-xs text-base-content/55"
                  numberOfLines={1}
                >
                  {u.id}
                </Text>
              </View>
              <View className="flex-row ms-2" style={{ gap: 6 }}>
                <Pressable
                  onPress={() => approve(u.id)}
                  disabled={busyId === u.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("group.a11y.approve", { name: u.name || u.id })}
                  accessibilityState={{ disabled: busyId === u.id, busy: busyId === u.id }}
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  className="flex-row items-center bg-primary   px-3 py-2"
                >
                  {busyId === u.id ? (
                    <ActivityIndicator size="small" color="#FAF4E8" />
                  ) : (
                    <>
                      <Check size={13} color="#FAF4E8" strokeWidth={2} />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-primary-content ms-1.5">
                        {t("group.approve")}
                      </Text>
                    </>
                  )}
                </Pressable>
                <Pressable
                  onPress={() => confirmReject(u)}
                  disabled={busyId === u.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("group.a11y.reject", { name: u.name || u.id })}
                  accessibilityState={{ disabled: busyId === u.id }}
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  className="flex-row items-center   px-3 py-2"
                >
                  <X size={13} color="#CC272E" strokeWidth={1.75} />
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-error ms-1.5">
                    {t("group.reject")}
                  </Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
