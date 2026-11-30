// Admin pages — list server content pages. Active tab opens the editor; Deleted
// tab offers restore. New page via the header button.

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, FileText, Folder } from "lucide-react-native";

import { AppHeader, HeaderButton } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useInk } from "../../src/lib/useInk.js";
import { SortableGroups, applyOrder } from "../../src/components/admin/SortableGroups.jsx";
import { Spinner } from "../../src/components/ui/Spinner.jsx";
import { EmptyState } from "../../src/components/ui/EmptyState.jsx";
import { ErrorState } from "../../src/components/ui/ErrorState.jsx";
import { Mirror } from "../../src/lib/direction.js";

const TABS = [
  { key: "active", labelKey: "adminContent.active" },
  { key: "deleted", labelKey: "adminContent.deleted" },
];

export default function AdminPages() {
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
        const res = await client.admin.getPages({ showDeleted: which === "deleted", limit: 100 });
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("adminContent.noAccess")
            : e?.message || t("adminContent.pages.couldNotLoad")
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

  async function restore(page) {
    if (busyId) return;
    setBusyId(page.id);
    try {
      await client.admin.restorePage({ pageId: page.id });
      setItems((arr) => arr.filter((p) => p.id !== page.id));
    } catch (e) {
      Alert.alert(t("adminContent.couldNotRestore"), e?.message || t("adminContent.tryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  const isDeleted = tab === "deleted";

  // One row. `handle` is the drag grip (active tab only), else null.
  function renderRow(page, { handle = null } = {}) {
    const isFolder = page.type === "Folder";
    return (
      <Pressable
        onPress={() =>
          isDeleted
            ? null
            : router.push(`/admin/page/${encodeURIComponent(page.id)}`)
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
            <FileText size={18} color={ink(0.6)} strokeWidth={1.75} />
          )}
        </View>
        <View className="flex-1 min-w-0">
          <Text className="font-ui text-base text-base-content" numberOfLines={1}>
            {page.title || t("adminContent.untitled")}
          </Text>
          <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
            {page.to && page.to !== "@public"
              ? t("adminContent.metaServer", { meta: page.slug ? `/${page.slug}` : page.id })
              : page.slug ? `/${page.slug}` : page.id}
          </Text>
        </View>
        {isDeleted ? (
          <Pressable
            onPress={() => restore(page)}
            disabled={busyId === page.id}
            accessibilityRole="button"
            accessibilityLabel={t("adminContent.a11y.restoreItem", { name: page.title || t("adminContent.untitled") })}
            accessibilityState={{ disabled: busyId === page.id, busy: busyId === page.id }}
            className="px-3 py-1.5 bg-base-200"
            android_ripple={{ color: "rgba(0,0,0,0.08)" }}
          >
            {busyId === page.id ? (
              <Spinner size="sm" />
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
      await client.admin.reorderPages({ ids });
    } catch (e) {
      Alert.alert(t("adminContent.orderFailed"), e?.message || t("adminContent.tryAgain"));
      load(tab);
    }
  }


  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={t("adminContent.pages.title")}
        right={<HeaderButton label={t("adminContent.new")} onPress={() => router.push("/admin/page/new")} />}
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
          parentKey="parentId"
          onReorder={handleReorder}
          renderRow={renderRow}
          refreshing={refreshing}
          onRefresh={() => load(tab, { isRefresh: true })}
          hint={t("adminContent.pages.dragHint")}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 96 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => load(tab, { isRefresh: true })} />
          }
        >
          {loading ? (
            <Spinner centered />
          ) : error ? (
            <ErrorState message={error} onRetry={() => load(tab)} />
          ) : items.length === 0 ? (
            <EmptyState
              message={
                isDeleted
                  ? t("adminContent.pages.emptyDeleted")
                  : t("adminContent.pages.emptyApp")
              }
            />
          ) : (
            items.map((page) => <View key={page.id}>{renderRow(page)}</View>)
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
