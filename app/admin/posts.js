// Admin posts — list public/server posts. Active tab opens the editor
// (403s server-side if not server-owned); Deleted tab offers restore.
// New post via the header button.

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
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useInk } from "../../src/lib/useInk.js";
import { Mirror } from "../../src/lib/direction.js";
import { AdminSearchBox } from "../../src/components/admin/AdminSearchBox.jsx";

const TABS = [
  { key: "active", labelKey: "adminContent.active" },
  { key: "deleted", labelKey: "adminContent.deleted" },
];

const TYPE_COLORS = {
  Note: "#b76c00",
  Article: "#006893",
  Media: "#009084",
  Link: "#417843",
  Event: "#cc272e",
};

export default function AdminPosts() {
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const { t } = useTranslation();

  const [tab, setTab] = useState("active");
  const [query, setQuery] = useState(""); // search text or an exact post id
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
        const res = await client.admin.getPosts({
          showDeleted: which === "deleted",
          ...(query ? { search: query } : {}),
        });
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("adminContent.noAccess")
            : e?.message || t("adminContent.posts.couldNotLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, tab, query, t]
  );

  useEffect(() => {
    load(tab);
  }, [tab, query]); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(
    useCallback(() => {
      load(tab);
    }, [tab, query]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function restore(post) {
    if (busyId) return;
    setBusyId(post.id);
    try {
      await client.admin.restorePost({ postId: post.id });
      setItems((arr) => arr.filter((p) => p.id !== post.id));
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
        title={t("adminContent.posts.title")}
        right={<HeaderButton label={t("adminContent.new")} onPress={() => router.push("/admin/post/new")} />}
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

      <AdminSearchBox placeholder={t("adminContent.posts.searchPlaceholder")} onSearch={setQuery} />

      <ScrollView
        keyboardShouldPersistTaps="handled"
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
              {query
                ? t("adminContent.posts.noMatches")
                : isDeleted
                ? t("adminContent.posts.emptyDeleted")
                : t("adminContent.posts.empty")}
            </Text>
            {!isDeleted && !query ? (
              <Text className="font-ui text-sm text-base-content/45 text-center leading-6">
                {t("adminContent.posts.emptyHint")}
              </Text>
            ) : null}
          </View>
        ) : (
          items.map((post) => (
            <Pressable
              key={post.id}
              onPress={() =>
                isDeleted
                  ? null
                  : router.push(`/admin/post/${encodeURIComponent(post.id)}`)
              }
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              accessible={!isDeleted}
              accessibilityRole={isDeleted ? undefined : "button"}
              className="flex-row items-center px-5 py-3.5 border-b border-base-200"
            >
              <View
                className="w-2 h-2 me-3"
                style={{ backgroundColor: TYPE_COLORS[post.type] || ink(0.3) }}
              />
              <View className="flex-1 min-w-0">
                <Text className="font-ui text-base text-base-content" numberOfLines={1}>
                  {post.title || post.summary || t("adminContent.untitled")}
                </Text>
                <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
                  {post.type} · {post.actorId}
                </Text>
              </View>
              {isDeleted ? (
                <Pressable
                  onPress={() => restore(post)}
                  disabled={busyId === post.id}
                  accessibilityRole="button"
                  accessibilityLabel={t("adminContent.a11y.restoreItem", { name: post.title || post.summary || t("adminContent.untitled") })}
                  accessibilityState={{ disabled: busyId === post.id, busy: busyId === post.id }}
                  className="px-3 py-1.5 bg-base-200"
                  android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                >
                  {busyId === post.id ? (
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
