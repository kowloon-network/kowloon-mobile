// Admin bookmarks — list server-owned bookmarks/folders. Active tab opens the
// editor; Deleted tab offers restore. New bookmark via the header button.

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
import { ChevronRight, Bookmark, Folder } from "lucide-react-native";

import { AppHeader, HeaderButton } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useInk } from "../../src/lib/useInk.js";
import { SortableGroups, applyOrder } from "../../src/components/admin/SortableGroups.jsx";
import { Mirror } from "../../src/lib/direction.js";

const TABS = [
  { key: "active", labelKey: "adminContent.active" },
  { key: "deleted", labelKey: "adminContent.deleted" },
];

export default function AdminBookmarks() {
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
        const res = await client.admin.getBookmarks({ showDeleted: which === "deleted", limit: 100 });
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("adminContent.noAccess")
            : e?.message || t("adminContent.bookmarks.couldNotLoad")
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

  // Refresh when returning from the editor.
  useFocusEffect(
    useCallback(() => {
      load(tab);
    }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function restore(item) {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await client.admin.restoreBookmark({ bookmarkId: item.id });
      setItems((arr) => arr.filter((b) => b.id !== item.id));
    } catch (e) {
      Alert.alert(t("adminContent.couldNotRestore"), e?.message || t("adminContent.tryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  const isDeleted = tab === "deleted";

  // One row. `handle` is the drag grip (active tab only), else null.
  function renderRow(item, { handle = null } = {}) {
    const isFolder = item.type === "Folder";
    return (
      <Pressable
        onPress={() =>
          isDeleted
            ? null
            : router.push(`/admin/bookmark/${encodeURIComponent(item.id)}`)
        }
        android_ripple={{ color: "rgba(0,0,0,0.05)" }}
        accessible={false}
        className="flex-row items-center px-5 py-3.5 border-b border-base-200"
      >
        {handle}
        <View className="me-3">
          {isFolder ? (
            <Folder size={18} color={ink(0.6)} strokeWidth={1.75} />
          ) : (
            <Bookmark size={18} color={ink(0.6)} strokeWidth={1.75} />
          )}
        </View>
        <View className="flex-1 min-w-0">
          <Text className="font-ui text-base text-base-content" numberOfLines={1}>
            {item.title || t("adminContent.untitled")}
          </Text>
          <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
            {item.to && item.to !== "@public"
              ? t("adminContent.metaServer", { meta: item.href || item.type })
              : item.href || item.type}
          </Text>
        </View>
        {isDeleted ? (
          <Pressable
            onPress={() => restore(item)}
            disabled={busyId === item.id}
            accessibilityRole="button"
            accessibilityLabel={t("adminContent.a11y.restoreItem", { name: item.title || t("adminContent.untitled") })}
            accessibilityState={{ disabled: busyId === item.id, busy: busyId === item.id }}
            className="px-3 py-1.5 bg-base-200"
            android_ripple={{ color: "rgba(0,0,0,0.08)" }}
          >
            {busyId === item.id ? (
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
    );
  }

  // Drag-to-reorder: show the new order straight away, then save it.
  async function handleReorder(ids) {
    setItems((arr) => applyOrder(arr, ids));
    try {
      await client.admin.reorderBookmarks({ ids });
    } catch (e) {
      Alert.alert(t("adminContent.orderFailed"), e?.message || t("adminContent.tryAgain"));
      load(tab);
    }
  }


  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.bookmarks.title")}
        right={<HeaderButton label={t("adminContent.new")} onPress={() => router.push("/admin/bookmark/new")} />}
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

      {!isDeleted && !loading && !error && items.length > 0 ? (
        <SortableGroups
          items={items}
          parentKey="parentFolder"
          onReorder={handleReorder}
          renderRow={renderRow}
          refreshing={refreshing}
          onRefresh={() => load(tab, { isRefresh: true })}
          hint={t("adminContent.bookmarks.dragHint")}
        />
      ) : (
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
                {isDeleted ? t("adminContent.bookmarks.emptyDeleted") : t("adminContent.bookmarks.empty")}
              </Text>
              {!isDeleted ? (
                <Text className="font-ui text-sm text-base-content/45 text-center leading-6">
                  {t("adminContent.bookmarks.emptyHint")}
                </Text>
              ) : null}
            </View>
          ) : (
            items.map((item) => <View key={item.id}>{renderRow(item)}</View>)
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
