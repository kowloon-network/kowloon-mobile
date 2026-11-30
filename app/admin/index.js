// Admin home -- same order as the web dashboard (frontend AdminDashboardPage):
//   1. Your community: the four numbers an admin actually watches
//   2. Moderation: open reports, each opening its report screen
//   3. Create new: quick actions
//   4. Sections, with a one-line description each
//   5. Server health, collapsed
//   6. A pointer to the admin guide
// Gated: reachable only from the admin entry (drawer / user menu), which shows
// only for server admins; the server also 403s every /admin/* call.

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Circle,
  Compass,
  ExternalLink,
  FileText,
  Flag,
  Mail,
  Palette,
  ScrollText,
  Settings,
  Users,
  Users2,
} from "lucide-react-native";

import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { ReportsList } from "../../src/components/admin/ReportsList.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useStaffRole, MOD_ADMIN_ROUTES } from "../../src/lib/useIsAdmin.js";
import { useInk } from "../../src/lib/useInk.js";

const REPORTS_SHOWN = 5;
const GUIDE_URL = "https://kowloon.network/docs/admin/quick-start/";

// `web` sections have no screen in the app yet; they open the web admin.
// label / desc are phrasebook keys (admin.nav.*, admin.sections.*).
const SECTIONS = [
  {
    label: "admin.nav.manage",
    items: [
      { route: "/admin/moderation", label: "admin.nav.moderation", desc: "admin.sections.moderation", Icon: Flag },
      { route: "/admin/users", label: "admin.nav.users", desc: "admin.sections.users", Icon: Users },
      { route: "/admin/posts", label: "admin.nav.posts", desc: "admin.sections.posts", Icon: FileText },
      { route: "/admin/circles", label: "admin.nav.circles", desc: "admin.sections.circles", Icon: Circle },
      { route: "/admin/groups", label: "admin.nav.groups", desc: "admin.sections.groups", Icon: Users2 },
    ],
  },
  {
    label: "admin.nav.community",
    items: [
      { web: "/admin/discovery", label: "admin.nav.discover", desc: "admin.sections.discover", Icon: Compass },
      { route: "/admin/pages", label: "admin.nav.pages", desc: "admin.sections.pages", Icon: BookOpen },
      { route: "/admin/bookmarks", label: "admin.nav.bookmarks", desc: "admin.sections.bookmarks", Icon: Bookmark },
    ],
  },
  {
    label: "admin.nav.system",
    items: [
      { route: "/admin/invites", label: "admin.nav.invites", desc: "admin.sections.invites", Icon: Mail },
      { route: "/admin/themes", label: "admin.nav.themes", desc: "admin.sections.themes", Icon: Palette },
      { route: "/admin/settings", label: "admin.nav.settings", desc: "admin.sections.settingsApp", Icon: Settings },
      { web: "/admin/logs", label: "admin.nav.logs", desc: "admin.sections.logs", Icon: ScrollText },
    ],
  },
];

const QUICK_ACTIONS = [
  { route: "/admin/invite/new", label: "admin.quick.invite", Icon: Mail },
  { route: "/admin/page/new", label: "admin.quick.page", Icon: BookOpen },
  { route: "/admin/bookmark/new", label: "admin.quick.bookmark", Icon: Bookmark },
  { route: "/admin/circle/new", label: "admin.quick.circle", Icon: Circle },
];

function fmtKb(n) {
  if (n == null) return "--";
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} GB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} MB`;
  return `${n} KB`;
}

function fmtUptime(s) {
  if (s == null) return "--";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
}

function fmtNum(v) {
  return typeof v === "number" ? v.toLocaleString() : "--";
}

// `onAction` adds an arrow at the right that opens the section's full screen;
// `actionLabel` (optional) sits beside the arrow.
function SectionTitle({ children, onAction, actionLabel, actionA11yLabel, first = false }) {
  const ink = useInk();
  return (
    <View
      className={`flex-row items-center justify-between border-b-2 border-base-300 pb-2 mb-1 ${first ? "mt-4" : "mt-8"}`}
    >
      <Text className="font-reading text-2xl text-base-content" accessibilityRole="header">
        {children}
      </Text>
      {onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={10}
          className="flex-row items-center"
          accessibilityRole="link"
          accessibilityLabel={actionA11yLabel}
        >
          {actionLabel ? (
            <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/70 mr-1.5">
              {actionLabel}
            </Text>
          ) : null}
          <ArrowRight size={22} color={ink(0.75)} strokeWidth={1.75} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Tile({ label, value, sub, onPress }) {
  return (
    <View className="w-1/2 p-1">
      <Pressable
        onPress={onPress}
        android_ripple={{ color: "rgba(0,0,0,0.05)" }}
        className="bg-base-200 px-4 py-3"
        accessibilityRole={onPress ? "link" : undefined}
      >
        <Text className="font-ui text-3xl font-bold text-base-content">{fmtNum(value)}</Text>
        <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/50 mt-1">{label}</Text>
        {sub ? <Text className="font-ui text-xs text-base-content/50 mt-0.5">{sub}</Text> : null}
      </Pressable>
    </View>
  );
}

function HealthRow({ label, value }) {
  return (
    <View className="flex-row items-baseline justify-between py-2 border-b border-base-200">
      <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/50 mr-3">{label}</Text>
      <Text numberOfLines={1} className="font-ui text-sm text-base-content flex-shrink text-right">
        {value ?? "--"}
      </Text>
    </View>
  );
}

function HealthGroup({ title, children }) {
  return (
    <View className="mt-3">
      <Text
        className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/40 mb-1"
        accessibilityRole="header"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function AdminHome() {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useActiveClient();
  const role = useStaffRole();
  const ink = useInk();
  const isAdmin = !!role; // admin or moderator may open this screen
  // Moderators only see what they can use (server/methods/auth/staffPolicy.js).
  // "/admin/page/new" -> "/admin/pages"; web links ("/admin/discovery") count too.
  const allowed = (to) =>
    role === "admin" ||
    MOD_ADMIN_ROUTES.has(to.replace(/\/new$/, "").replace(/\/(invite|page|bookmark|circle)$/, "/$1s")) ||
    to === "/admin/discovery";
  const go = (to) => (allowed(to) ? () => router.push(to) : undefined);

  const [stats, setStats] = useState(null);
  const [reports, setReports] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [healthOpen, setHealthOpen] = useState(false);

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [s, r] = await Promise.all([
          client.admin.serverStats(),
          client.admin
            .getFlagged({ status: "open", limit: REPORTS_SHOWN })
            .catch(() => null),
        ]);
        setStats(s || null);
        setReports(
          r ? { items: r.orderedItems || r.items || [], total: r.totalItems ?? 0 } : { items: [], total: 0, failed: true }
        );
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("admin.noAdminAccess")
            : e?.message || t("admin.dash.couldntLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, t]
  );

  useEffect(() => {
    load();
  }, [load]);

  const openWeb = (path) => {
    const base = (client?.admin?.http?.baseUrl || "").replace(/\/$/, "");
    if (base) Linking.openURL(`${base}${path}`);
  };

  const c = stats?.counts || {};
  const a = stats?.activity || {};
  const m = stats?.media || {};
  const srv = stats?.server || {};
  const db = stats?.database || {};
  const disk = stats?.disk || null;
  const diskTight = disk?.usedPct != null && disk.usedPct >= 85;
  const openTotal = reports?.total ?? c.openFlags ?? 0;

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("nav.serverAdmin")} />

      {!isAdmin && !loading ? (
        <View className="px-6 py-20 items-center">
          <Text className="font-ui text-base text-base-content/70 text-center">
            {t("admin.noStaffAccess")}
          </Text>
        </View>
      ) : loading ? (
        <View className="py-20 items-center">
          <ActivityIndicator />
        </View>
      ) : error ? (
        <Text className="font-ui text-sm text-error px-5 py-6">{error}</Text>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 96 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} />}
        >
          {diskTight ? (
            <View className="flex-row items-start border-2 border-warning bg-warning/10 px-4 py-3 mt-4">
              <AlertTriangle size={18} color={ink(0.7)} strokeWidth={1.75} />
              <Text className="font-ui text-sm text-base-content ml-3 flex-1">
                {t("admin.dash.diskFull", { pct: disk.usedPct })}
              </Text>
            </View>
          ) : null}

          {/* 1. Your community */}
          <SectionTitle first>{t("admin.dash.community")}</SectionTitle>
          <View className="flex-row flex-wrap -mx-1 mt-1">
            <Tile
              label={t("admin.dash.members")}
              value={c.users}
              sub={a.newUsersWeek != null ? t("admin.dash.newThisWeek", { count: a.newUsersWeek }) : null}
              onPress={go("/admin/users")}
            />
            <Tile
              label={t("admin.dash.postsToday")}
              value={a.postsToday}
              sub={c.posts != null ? t("admin.dash.inAll", { count: c.posts }) : null}
              onPress={go("/admin/posts")}
            />
            <Tile label={t("admin.dash.groups")} value={c.groups} onPress={go("/admin/groups")} />
            <Tile
              label={t("admin.dash.invites")}
              value={c.activeInvites}
              sub={
                a.invitesUsed != null
                  ? t("admin.dash.invitesActiveUsed", { count: a.invitesUsed })
                  : t("admin.dash.invitesActive")
              }
              onPress={go("/admin/invites")}
            />
          </View>

          {/* 2. Moderation */}
          <SectionTitle
            onAction={() => router.push("/admin/moderation")}
            actionLabel={openTotal > REPORTS_SHOWN ? t("admin.dash.openCount", { count: openTotal }) : null}
            actionA11yLabel={
              openTotal > REPORTS_SHOWN
                ? t("admin.dash.allOpenReports", { count: openTotal })
                : t("admin.dash.openModeration")
            }
          >
            {t("admin.dash.moderation")}
          </SectionTitle>
          {reports?.failed ? (
            <Text className="font-ui text-sm text-error py-3">{t("admin.dash.couldntLoadReports")}</Text>
          ) : (
            <ReportsList flags={reports?.items || []} empty={t("admin.dash.noOpenReports")} />
          )}

          {/* 3. Quick actions */}
          <SectionTitle>{t("admin.dash.createNew")}</SectionTitle>
          <View className="flex-row mt-2" style={{ gap: 8 }}>
            {QUICK_ACTIONS.filter((q) => allowed(q.route)).map(({ route, label, Icon }) => (
              <Pressable
                key={label}
                onPress={() => router.push(route)}
                android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                className="flex-1 items-center py-3 border-2 border-base-300"
                accessibilityRole="button"
              >
                <Icon size={18} color={ink(0.6)} strokeWidth={1.75} />
                <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/70 mt-1">
                  {t(label)}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* 4. Sections */}
          {SECTIONS.map((g) => ({ ...g, items: g.items.filter((i) => allowed(i.route || i.web)) })).filter((g) => g.items.length).map((group) => (
            <View key={group.label}>
              <SectionTitle>{t(group.label)}</SectionTitle>
              {group.items.map(({ route, web, label, desc, Icon }) => (
                <Pressable
                  key={label}
                  onPress={() => (web ? openWeb(web) : router.push(route))}
                  android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                  className="flex-row items-center py-3 border-b border-base-200"
                  accessibilityRole="link"
                >
                  <Icon size={20} color={ink(0.6)} strokeWidth={1.75} />
                  <View className="flex-1 min-w-0 ml-3">
                    <Text className="font-ui text-base text-base-content">{t(label)}</Text>
                    <Text numberOfLines={1} className="font-ui text-xs text-base-content/50 mt-0.5">
                      {web ? t("admin.sections.opensOnWeb", { desc: t(desc) }) : t(desc)}
                    </Text>
                  </View>
                  {web ? (
                    <ExternalLink size={16} color={ink(0.35)} strokeWidth={1.75} />
                  ) : (
                    <ChevronRight size={18} color={ink(0.35)} strokeWidth={1.75} />
                  )}
                </Pressable>
              ))}
            </View>
          ))}

          {/* 5. Server health, collapsed */}
          <View className="mt-8 border-2 border-base-300">
            <Pressable
              onPress={() => setHealthOpen((o) => !o)}
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              className="flex-row items-center px-4 py-3"
              accessibilityRole="button"
              accessibilityState={{ expanded: healthOpen }}
            >
              <View className="flex-1">
                <Text className="font-reading text-xl text-base-content">{t("admin.dash.serverHealth")}</Text>
                <Text className="font-ui text-xs text-base-content/50">
                  {t("admin.dash.healthSummary", {
                    first: disk ? t("admin.dash.diskUsed", { pct: disk.usedPct }) : t("admin.dash.storage"),
                    uptime: fmtUptime(srv.uptimeSeconds),
                  })}
                </Text>
              </View>
              {healthOpen ? (
                <ChevronDown size={18} color={ink(0.4)} strokeWidth={1.75} />
              ) : (
                <ChevronRight size={18} color={ink(0.4)} strokeWidth={1.75} />
              )}
            </Pressable>
            {healthOpen ? (
              <View className="px-4 pb-4">
                <HealthGroup title={t("admin.dash.storage")}>
                  {disk ? (
                    <HealthRow
                      label={t("admin.dash.disk")}
                      value={t("admin.dash.diskValue", {
                        used: fmtKb(disk.usedKb),
                        total: fmtKb(disk.totalKb),
                        pct: disk.usedPct,
                      })}
                    />
                  ) : null}
                  <HealthRow
                    label={t("admin.dash.media")}
                    value={t("admin.dash.mediaValue", { files: fmtNum(m.totalFiles), size: fmtKb(m.totalSizeKb) })}
                  />
                  <HealthRow label={t("admin.dash.photosVideos")} value={`${fmtNum(m.photos)} / ${fmtNum(m.videos)}`} />
                  <HealthRow label={t("admin.dash.audioDocs")} value={`${fmtNum(m.audio)} / ${fmtNum(m.documents)}`} />
                  <HealthRow label={t("admin.dash.database")} value={fmtKb(db.storageKb)} />
                </HealthGroup>
                <HealthGroup title={t("admin.dash.machine")}>
                  <HealthRow label={t("admin.dash.uptime")} value={fmtUptime(srv.uptimeSeconds)} />
                  <HealthRow
                    label={t("admin.dash.memoryFree")}
                    value={
                      srv.memoryMb
                        ? t("admin.dash.memoryValue", { free: srv.memoryMb.free, total: srv.memoryMb.total })
                        : null
                    }
                  />
                  <HealthRow
                    label={t("admin.dash.serverProcess")}
                    value={
                      srv.memoryMb?.processHeap != null ? t("admin.dash.mbValue", { n: srv.memoryMb.processHeap }) : null
                    }
                  />
                  <HealthRow label={t("admin.dash.node")} value={srv.nodeVersion} />
                  <HealthRow label={t("admin.dash.platform")} value={srv.platform ? `${srv.platform}/${srv.arch}` : null} />
                </HealthGroup>
                <HealthGroup title={t("admin.dash.totals")}>
                  <HealthRow label={t("admin.dash.replies")} value={fmtNum(c.replies)} />
                  <HealthRow label={t("admin.dash.reactions")} value={fmtNum(c.reacts)} />
                  <HealthRow label={t("admin.dash.pages")} value={fmtNum(c.pages)} />
                  <HealthRow
                    label={t("admin.dash.newMembers")}
                    value={`${fmtNum(a.newUsersMonth)} / ${fmtNum(a.newUsersYear)}`}
                  />
                </HealthGroup>
              </View>
            ) : null}
          </View>

          {/* 6. Guide */}
          <Pressable
            onPress={() => Linking.openURL(GUIDE_URL)}
            className="flex-row items-center mt-8"
            accessibilityRole="link"
          >
            <Compass size={14} color={ink(0.55)} strokeWidth={1.75} />
            <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/60 mx-2">
              {t("admin.dash.guide")}
            </Text>
            <ExternalLink size={12} color={ink(0.45)} strokeWidth={1.75} />
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
