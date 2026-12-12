// Group detail — a profile page: hero, info, actions, and the member list.
// The group's posts live in the Feed screen ("View Feed", members only); this
// screen is about the group itself. The FAB posts to the group when the viewer can.

import { useCallback, useMemo, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  RefreshControl,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import {
  Compass,
  Flag,
  Ban,
  Inbox,
  LogIn,
  LogOut,
  MapPin,
  MoreHorizontal,
  Newspaper,
  Pencil,
  Share2,
  Trash2,
} from "lucide-react-native";

import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { GroupAvatar } from "../../../src/components/groups/GroupAvatar.jsx";
import { GroupMemberSheet } from "../../../src/components/groups/GroupMemberSheet.jsx";
import { AddToDiscoveryModal } from "../../../src/components/discover/AddToDiscoveryModal.jsx";
import { ReportSheet } from "../../../src/components/posts/FlagSheet.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { resolveImageUrl } from "../../../src/lib/resolveImageUrl.js";
import { joinNeedsApproval } from "../../../src/lib/groups.js";
import {
  groupVisibilityText,
  rsvpPolicyText,
} from "../../../src/components/groups/GroupCard.jsx";
import { selectActiveAccount } from "../../../src/state/accountsSlice.js";
import { useInk } from "../../../src/lib/useInk.js";
import { useIsStaff } from "../../../src/lib/useIsAdmin.js";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { Mirror } from "../../../src/lib/direction.js";
import { loadErrorMessage } from "../../../src/lib/notFound.js";
import { usePullRefresh } from "../../../src/lib/usePullRefresh.js";
function memberView(m) {
  return {
    id: m?.id,
    name: m?.name || m?.displayName || m?.id,
    icon: m?.icon || m?.profile?.icon || null,
    // role (owner/admin/moderator/member) and the moderation actions the
    // viewer may take on them -- both decided by the server.
    role: m?.role || "member",
    actions: Array.isArray(m?.actions) ? m.actions : [],
  };
}

function isLocalToServer(userId, serverDomain) {
  if (!userId || !serverDomain) return false;
  return userId.endsWith(`@${serverDomain}`);
}

export default function GroupDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const insets = useSafeAreaInsets();
  const ink = useInk();
  const { t } = useTranslation();

  const [group, setGroup] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [viewerCanReview, setViewerCanReview] = useState(false);
  // Viewer has a join request waiting for approval (server: viewerPending).
  const [requested, setRequested] = useState(false);
  const [managing, setManaging] = useState(null); // member whose menu is open
  const isAdmin = useIsStaff(); // admins and moderators can feature on Discover

  // quiet: refresh after a moderation action without the full-screen spinner.
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!client || !id) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [groupRes, membersRes] = await Promise.all([
        client.feeds.getGroup({ groupId: String(id) }),
        client.feeds.getGroupMembers({ groupId: String(id) }).catch(() => null),
      ]);
      setGroup(groupRes?.item || groupRes?.group || groupRes || null);
      const mlist =
        membersRes?.orderedItems ||
        membersRes?.items ||
        membersRes?.members ||
        [];
      setMembers(mlist.map(memberView));
      setViewerCanReview(!!membersRes?.viewerCanReview);
      setRequested(!!membersRes?.viewerPending);
    } catch (e) {
      setError(loadErrorMessage(e, t, { id: String(id), kind: "group", fallback: t("group.loadFailed") }));
    } finally {
      setLoading(false);
    }
  }, [client, id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  const reloadQuiet = useCallback(() => load({ quiet: true }), [load]);
  const { refreshing, onRefresh } = usePullRefresh(reloadQuiet);

  const ownerId = group?.actorId || group?.actor?.id;
  const isOwner = !!account?.id && ownerId === account.id;
  const isMember = useMemo(
    () => !!account?.id && members.some((m) => m.id === account.id),
    [members, account?.id]
  );
  const canPost = isOwner || isMember;
  const visibility = groupVisibilityText(t, group?.to, account?.server);
  const viewerIsLocal = isLocalToServer(account?.id, account?.server);
  const needsApproval = joinNeedsApproval(group?.rsvpPolicy, viewerIsLocal);
  const inviteOnly = group?.rsvpPolicy === "inviteOnly";

  // Shareable group URL — prefer the group's canonical url, else build the web
  // URL from the group id's home domain.
  const groupIdStr = String(id);
  const groupDomain = groupIdStr.split("@")[1] || account?.server;
  // Groups are server-only for now (server refuses cross-server joins), so
  // no Join on another server's group.
  const groupIsRemote = !!account?.server && groupDomain !== account.server;
  const shareUrl =
    group?.url ||
    (groupDomain
      ? `https://${groupDomain}/groups/${encodeURIComponent(groupIdStr)}`
      : null);

  // Share a group internally (as a Link post) or externally (OS share sheet) (#70).
  function handleShareGroup() {
    if (!shareUrl) return;
    Alert.alert(group?.name || t("group.shareTitle"), t("group.shareMessage"), [
      {
        text: t("group.postAsLink"),
        onPress: () =>
          router.push({
            pathname: "/compose",
            params: { type: "Link", href: shareUrl, title: group?.name || "" },
          }),
      },
      {
        text: t("group.shareVia"),
        onPress: () =>
          Share.share({
            url: shareUrl,
            message: group?.name ? `${group.name}\n${shareUrl}` : shareUrl,
            title: group?.name || "",
          }).catch(() => {}),
      },
      { text: t("common.cancel"), style: "cancel" },
    ]);
  }

  async function handleJoin() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await client.activities.joinGroup({ groupId: String(id) });
      // An approval-only join lands in the group's Pending list; say so
      // rather than leaving the Request button looking untouched.
      if (res?.result?.status === "pending") setRequested(true);
      await load({ quiet: true });
    } catch (e) {
      Alert.alert(
        needsApproval ? t("group.requestFailedTitle") : t("group.joinFailedTitle"),
        e?.message || t("post.pleaseTryAgain")
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    if (busy) return;
    Alert.alert(
      t("group.leaveTitle"),
      t("group.leaveBody", { name: group?.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("group.leave"),
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await client.activities.leaveGroup({ groupId: String(id) });
              await load();
            } catch (e) {
              Alert.alert(t("group.leaveFailed"), e?.message || t("post.pleaseTryAgain"));
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  }

  function confirmDelete() {
    Alert.alert(
      t("group.deleteTitle"),
      t("group.deleteBody", { name: group?.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: handleDelete },
      ]
    );
  }

  async function handleDelete() {
    if (busy) return;
    setBusy(true);
    try {
      await client.activities.deleteGroup({ groupId: String(id) });
      router.back();
    } catch (e) {
      Alert.alert(t("group.deleteFailed"), e?.message || t("post.pleaseTryAgain"));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={group?.name} />
      <ScrollView
        contentContainerStyle={{
          paddingBottom: (insets.bottom || 0) + (canPost ? 100 : 40),
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <View className="py-20 items-center px-6">
            <Text className="font-ui text-base text-error text-center mb-4">
              {error}
            </Text>
            <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : group ? (
          <>
            {/* Hero banner */}
            {group.image ? (
              <Image
                source={{ uri: resolveImageUrl(group.image, account?.baseUrl) }}
                style={{ width: "100%", aspectRatio: 3 }}
                resizeMode="cover"
                accessible={false}
              />
            ) : null}

            {/* Group header */}
            <View className="px-5 pt-4 pb-5  ">
              <View className="flex-row items-center">
                <GroupAvatar group={group} size={60} baseUrl={account?.baseUrl} />
                <View className="flex-1 ms-4 min-w-0">
                  <Text
                    accessibilityRole="header"
                    className="font-ui text-2xl text-base-content leading-tight"
                    style={dirStyle(group.name)}
                  >
                    {group.name}
                  </Text>
                  <Text className="font-ui text-[11px] uppercase tracking-[0.16em] text-base-content/55 mt-1">
                    {visibility} · {rsvpPolicyText(t, group.rsvpPolicy)}
                    {typeof group.memberCount === "number"
                      ? ` · ${t("common.members", { count: group.memberCount })}`
                      : ""}
                  </Text>
                </View>
              </View>

              {group.summary ? (
                <Text className="font-ui text-base text-base-content/80 leading-relaxed mt-4" style={dirStyle(group.summary)}>
                  {group.summary}
                </Text>
              ) : null}

              {group.location?.name ? (
                <View className="flex-row items-center mt-3">
                  <MapPin size={13} color={ink(0.55)} strokeWidth={1.75} />
                  <Text className="font-ui text-[11px] uppercase tracking-[0.16em] text-base-content/55 ms-1.5 flex-1" style={dirStyle(group.location.name)}>
                    {group.location.name}
                  </Text>
                </View>
              ) : null}

              {/* Actions */}
              <View className="flex-row items-center mt-5 flex-wrap" style={{ gap: 10 }}>
                {/* A group's feed is for its members only (owner rule). */}
                {canPost ? (
                  <Pressable
                    onPress={() =>
                      router.push(`/feed?view=${encodeURIComponent(String(id))}`)
                    }
                    android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                    accessibilityRole="button"
                    className="flex-row items-center   px-3 py-2"
                  >
                    <Newspaper size={13} color={ink(0.85)} strokeWidth={1.75} />
                    <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                      {t("group.viewFeed")}
                    </Text>
                  </Pressable>
                ) : null}

                {shareUrl ? (
                  <Pressable
                    onPress={handleShareGroup}
                    android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                    accessibilityRole="button"
                    className="flex-row items-center   px-3 py-2"
                  >
                    <Share2 size={13} color={ink(0.85)} strokeWidth={1.75} />
                    <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                      {t("common.share")}
                    </Text>
                  </Pressable>
                ) : null}

                {account?.id && !isOwner ? (
                  isMember ? (
                    <Pressable
                      onPress={handleLeave}
                      disabled={busy}
                      accessibilityLabel={t("group.leave")}
                      accessibilityState={{ disabled: busy, busy }}
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Mirror><LogOut size={13} color={ink(0.85)} strokeWidth={1.75} /></Mirror>
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                        {busy ? "…" : t("group.leave")}
                      </Text>
                    </Pressable>
                  ) : groupIsRemote ? (
                    <Text className="font-ui text-[11px] text-base-content/55 px-1 py-2">
                      {t("group.otherServerOnly", { domain: groupDomain })}
                    </Text>
                  ) : inviteOnly ? null : requested ? (
                    <View
                      accessible
                      accessibilityLabel={t("group.requested")}
                      className="flex-row items-center px-3 py-2"
                    >
                      <Mirror><LogIn size={13} color={ink(0.5)} strokeWidth={1.75} /></Mirror>
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/55 ms-1.5">
                        {t("group.requested")}
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={handleJoin}
                      disabled={busy}
                      android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                      accessibilityRole="button"
                      accessibilityLabel={needsApproval ? t("group.request") : t("group.join")}
                      accessibilityState={{ disabled: busy, busy }}
                      className="flex-row items-center bg-primary   px-3 py-2"
                    >
                      <Mirror><LogIn size={13} color="#FAF4E8" strokeWidth={1.75} /></Mirror>
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-primary-content ms-1.5">
                        {busy ? "…" : needsApproval ? t("group.request") : t("group.join")}
                      </Text>
                    </Pressable>
                  )
                ) : null}

                {viewerCanReview ? (
                  <>
                    <Pressable
                      onPress={() =>
                        router.push(`/group/${encodeURIComponent(String(id))}/pending`)
                      }
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Inbox size={13} color={ink(0.85)} strokeWidth={1.75} />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                        {t("group.pending")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        router.push(`/group/${encodeURIComponent(String(id))}/blocked`)
                      }
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Ban size={13} color={ink(0.85)} strokeWidth={1.75} />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                        {t("group.mod.blocked")}
                      </Text>
                    </Pressable>
                  </>
                ) : null}

                {isOwner ? (
                  <>
                    <Pressable
                      onPress={() =>
                        router.push(`/group/${encodeURIComponent(String(id))}/edit`)
                      }
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Pencil size={13} color={ink(0.85)} strokeWidth={1.75} />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                        {t("common.edit")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={confirmDelete}
                      disabled={busy}
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Trash2 size={13} color="#CC272E" strokeWidth={1.75} />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-error ms-1.5">
                        {t("common.delete")}
                      </Text>
                    </Pressable>
                  </>
                ) : null}

                {account?.id && !isOwner ? (
                  <Pressable
                    onPress={() => setReportOpen(true)}
                    android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                    accessibilityRole="button"
                    className="flex-row items-center   px-3 py-2"
                  >
                    <Flag size={13} color={ink(0.85)} strokeWidth={1.75} />
                    <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                      {t("common.report")}
                    </Text>
                  </Pressable>
                ) : null}

                {isAdmin ? (
                  <Pressable
                    onPress={() => setDiscoveryOpen(true)}
                    android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                    accessibilityRole="button"
                    className="flex-row items-center   px-3 py-2"
                  >
                    <Compass size={13} color={ink(0.85)} strokeWidth={1.75} />
                    <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                      {t("post.addToDiscovery")}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            {/* Members */}
            <View className="px-5 pt-5">
              <Text
                accessibilityRole="header"
                className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50 mb-3"
              >
                {members.length
                  ? t("group.membersWithCount", { count: members.length })
                  : t("group.members")}
              </Text>

              {members.length === 0 ? (
                <Text className="font-ui text-sm text-base-content/55 leading-6">
                  {t("group.noMembers")}
                </Text>
              ) : (
                members.map((m) => {
                  const roleLabel = m.role !== "member" ? t(`group.role.${m.role}`) : null;
                  return (
                    <View key={m.id} className="flex-row items-center">
                      <Pressable
                        onPress={() =>
                          router.push(`/user/${encodeURIComponent(m.id)}`)
                        }
                        android_ripple={{ color: "rgba(0,0,0,0.04)" }}
                        accessibilityRole="button"
                        accessibilityLabel={
                          roleLabel
                            ? t("group.a11y.openMemberWithRole", { name: m.name, role: roleLabel })
                            : t("group.a11y.openMember", { name: m.name })
                        }
                        className="flex-1 flex-row items-center py-3 min-w-0"
                      >
                        <Avatar actor={m} size={36} baseUrl={account?.baseUrl} />
                        <View className="flex-1 ms-3 min-w-0">
                          <Text
                            className="font-ui text-sm font-bold text-base-content"
                            numberOfLines={1}
                            style={dirStyle(m.name)}
                          >
                            {m.name}
                          </Text>
                          <Text
                            className="font-ui text-xs text-base-content/55"
                            numberOfLines={1}
                          >
                            {m.id}
                          </Text>
                        </View>
                        {roleLabel ? (
                          <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/50 ms-2">
                            {roleLabel}
                          </Text>
                        ) : null}
                      </Pressable>
                      {m.actions.length ? (
                        <Pressable
                          onPress={() => setManaging(m)}
                          android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                          accessibilityRole="button"
                          accessibilityLabel={t("group.a11y.memberActions", { name: m.name })}
                          hitSlop={8}
                          className="ps-3 py-3"
                        >
                          <MoreHorizontal size={18} color={ink(0.6)} strokeWidth={2} />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* FAB — only when viewer can post to this group */}
      {canPost ? (
        <Pressable
          onPress={() =>
            router.push(
              `/compose?to=${encodeURIComponent(String(id))}&toName=${encodeURIComponent(group?.name || "")}`
            )
          }
          style={{ bottom: (insets.bottom || 0) + 32, end: 20 }}
          className="absolute w-14 h-14 bg-primary   items-center justify-center"
          android_ripple={{ color: "rgba(255,255,255,0.15)" }}
          accessibilityRole="button"
          accessibilityLabel={t("group.a11y.postTo", { name: group?.name || "" })}
        >
          <Text
            accessible={false}
            className="text-primary-content text-3xl leading-none mt-[-2px]"
          >
            +
          </Text>
        </Pressable>
      ) : null}

      <GroupMemberSheet
        visible={!!managing}
        onClose={() => setManaging(null)}
        client={client}
        groupId={String(id)}
        member={managing}
        viewerId={account?.id}
        onDone={() => load({ quiet: true })}
      />

      {group ? (
        <ReportSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          client={client}
          targetId={group.id || String(id)}
          noun="group"
        />
      ) : null}

      {isAdmin && group ? (
        <AddToDiscoveryModal
          item={group}
          refType="Group"
          visible={discoveryOpen}
          onClose={() => setDiscoveryOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}
