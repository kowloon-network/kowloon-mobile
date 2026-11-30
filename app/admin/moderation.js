// Admin moderation -- a top switch between the report queue (filtered by
// status; each report opens app/admin/report/[id].js, which holds the
// actions), the server's Blocked and Defederated lists, and banned emails.

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { ReportsList } from "../../src/components/admin/ReportsList.jsx";
import { BlocklistView } from "../../src/components/admin/BlocklistView.jsx";
import { BannedEmailsView } from "../../src/components/admin/BannedEmailsView.jsx";
import { useStaffRole } from "../../src/lib/useIsAdmin.js";

// Labels are admin.moderation.tabs.<key> / admin.moderation.status.<key>.
const SECTIONS = [{ key: "reports" }, { key: "blocked" }, { key: "defederated" }, { key: "emails" }];

const STATUSES = [{ key: "open" }, { key: "resolved" }, { key: "dismissed" }];

export default function Moderation() {
  const { t } = useTranslation();
  const client = useActiveClient();
  // Moderators don't see the banned-emails list (it's people's addresses).
  const isMod = useStaffRole() === "mod";
  const sections = isMod ? SECTIONS.filter((s) => s.key !== "emails") : SECTIONS;

  const [section, setSection] = useState("reports");
  const [status, setStatus] = useState("open");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(
    async (nextStatus, { isRefresh = false } = {}) => {
      if (!client) return;
      const s = nextStatus ?? status;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.admin.getFlagged({ status: s });
        setItems(res?.orderedItems || res?.items || []);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("admin.noAdminAccess")
            : e?.message || t("admin.moderation.couldntLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, status, t]
  );

  useEffect(() => {
    load(status);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  const isOpen = status === "open";

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("admin.moderation.title")} />

      {/* Section switch */}
      <View className="flex-row bg-base-200" accessibilityRole="tablist">
        {sections.map((sec) => {
          const active = section === sec.key;
          return (
            <Pressable
              key={sec.key}
              onPress={() => setSection(sec.key)}
              className={`flex-1 items-center py-3 ${active ? "bg-secondary" : ""}`}
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text
                numberOfLines={1}
                className={`font-ui uppercase tracking-[0.12em] text-[10px] ${
                  active ? "text-secondary-content" : "text-base-content/55"
                }`}
              >
                {t(`admin.moderation.tabs.${sec.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {section === "blocked" || section === "defederated" ? (
        <BlocklistView key={section} list={section} />
      ) : section === "emails" ? (
        <BannedEmailsView />
      ) : (
      <>
      {/* Status tabs */}
      <View className="flex-row border-b border-base-200" accessibilityRole="tablist">
        {STATUSES.map((s) => {
          const active = status === s.key;
          return (
            <Pressable
              key={s.key}
              onPress={() => setStatus(s.key)}
              className={`flex-1 items-center py-3 ${active ? "border-b-2 border-primary" : ""}`}
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text
                className={`font-ui uppercase tracking-[0.14em] text-[11px] ${
                  active ? "text-base-content" : "text-base-content/45"
                }`}
              >
                {t(`admin.moderation.status.${s.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(status, { isRefresh: true })}
          />
        }
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <Text className="font-ui text-sm text-error px-5 py-6">{error}</Text>
        ) : (
          <View className="px-5 pt-2">
            <ReportsList
              flags={items}
              showReason
              showStatus={!isOpen}
              empty={
                isOpen
                  ? t("admin.moderation.emptyOpen")
                  : status === "resolved"
                  ? t("admin.moderation.emptyResolved")
                  : t("admin.moderation.emptyDismissed")
              }
            />
          </View>
        )}
      </ScrollView>
      </>
      )}
    </SafeAreaView>
  );
}
