// Admin circles — list server-owned + user-owned circles. Active tab opens
// the editor (403s server-side if not server-owned); Deleted tab offers
// restore. New circle via the header button.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useRouter } from "expo-router";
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
import { ChevronRight } from "lucide-react-native";

import { AppHeader, HeaderButton } from "../../src/components/nav/AppHeader.jsx";
import { CircleAvatar } from "../../src/components/circles/CircleAvatar.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useInk } from "../../src/lib/useInk.js";
import { Mirror } from "../../src/lib/direction.js";

const TABS = [
  { key: "active", labelKey: "adminContent.active" },
  { key: "deleted", labelKey: "adminContent.deleted" },
];

export default function AdminCircles() {
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const { t } = useTranslation();

  const [tab, setTab] = useState("active");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    async (nextTab, { isRefresh = false } = {}) => {
      if (!client) return;
      const which = nextTab ?? tab;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.admin.getCircles({ showDeleted: which === "deleted" });
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("adminContent.noAccess")
            : e?.message || t("adminContent.circles.couldNotLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, tab, t]
  );

  useEffect(() => {
    load(tab);
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      load(tab);
    }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function restore(circle) {
    if (busyId) return;
    setBusyId(circle.id);
    try {
      await client.admin.restoreCircle({ circleId: circle.id });
      setItems((arr) => arr.filter((c) => c.id !== circle.id));
    } catch (e) {
      Alert.alert(t("adminContent.couldNotRestore"), e?.message || t("adminContent.tryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  const isDeleted = tab === "deleted";

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.circles.title")}
        right={<HeaderButton label={t("adminContent.new")} onPress={() => router.push("/admin/circle/new")} />}
      />

      <View className="flex-row border-b border-base-200">
        {TABS.map((tb) => {
          const active = tab === tb.key;
          return (
            <Pressable
              key={tb.key}
              onPress={() => setTab(tb.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              className={`flex-1 items-center py-3 ${active ? "border-b-2 border-primary" : ""}`}
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            >
              <Text
                className={`font-ui uppercase tracking-[0.14em] text-[11px] ${
                  active ? "text-base-content" : "text-base-content/45"
                }`}
              >
                {t(tb.labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load(tab, { isRefresh: true })} />
        }
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <Text className="font-ui text-sm text-error px-5 py-6">{error}</Text>
        ) : items.length === 0 ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-base text-base-content/70 text-center mb-1">
              {isDeleted ? t("adminContent.circles.emptyDeleted") : t("adminContent.circles.empty")}
            </Text>
            {!isDeleted ? (
              <Text className="font-ui text-sm text-base-content/45 text-center leading-6">
                {t("adminContent.circles.emptyHint")}
              </Text>
            ) : null}
          </View>
        ) : (
          items.map((circle) => (
            <Pressable
              key={circle.id}
              onPress={() =>
                isDeleted
                  ? null
                  : router.push(`/admin/circle/${encodeURIComponent(circle.id)}`)
              }
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              accessible={!isDeleted}
              accessibilityRole={isDeleted ? undefined : "button"}
              className="flex-row items-center px-5 py-3.5 border-b border-base-200"
            >
              <CircleAvatar circle={circle} size={36} />
              <View className="flex-1 min-w-0 ms-3">
                <Text className="font-ui text-base text-base-content" numberOfLines={1}>
                  {circle.name || t("adminContent.untitled")}
                </Text>
                <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
                  {circle.actorId} · {t("common.members", { count: circle.memberCount ?? 0 })}
                </Text>
              </View>
              {isDeleted ? (
                <Pressable
                  onPress={() => restore(circle)}
                  disabled={busyId === circle.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("adminContent.a11y.restoreItem", { name: circle.name || t("adminContent.untitled") })}
                  accessibilityState={{ disabled: busyId === circle.id, busy: busyId === circle.id }}
                  className="px-3 py-1.5 bg-base-200"
                  android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                >
                  {busyId === circle.id ? (
                    <ActivityIndicator size="small" />
                  ) : (
                    <Text className="font-ui uppercase tracking-[0.12em] text-[10px] text-base-content">
                      {t("adminContent.restore")}
                    </Text>
                  )}
                </Pressable>
              ) : (
                <Mirror><ChevronRight size={18} color={ink(0.35)} strokeWidth={1.75} /></Mirror>
              )}
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
