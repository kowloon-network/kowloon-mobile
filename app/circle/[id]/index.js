// Circle detail — view a circle, its members, and (for the owner) manage it.
//
// Owner sees Edit / Delete and can remove members inline. Any logged-in user
// can copy the circle (copy-as-new or add its members to one of their own).

import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  RefreshControl,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import { Trans, useTranslation } from "react-i18next";
import { Compass, Newspaper, Pencil, Trash2, X } from "lucide-react-native";

import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { CircleAvatar } from "../../../src/components/circles/CircleAvatar.jsx";
import { CircleHeartButton } from "../../../src/components/circles/CircleHeartButton.jsx";
import { CopyCircleMenu } from "../../../src/components/circles/CopyCircleMenu.jsx";
import { AddToDiscoveryModal } from "../../../src/components/discover/AddToDiscoveryModal.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { circleVisibilityText } from "../../../src/components/circles/CircleCard.jsx";
import { selectActiveAccount } from "../../../src/state/accountsSlice.js";
import { useInk } from "../../../src/lib/useInk.js";
import { useStaffRole } from "../../../src/lib/useIsAdmin.js";
import { Spinner } from "../../../src/components/ui/Spinner.jsx";
import { ErrorState } from "../../../src/components/ui/ErrorState.jsx";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { loadErrorMessage } from "../../../src/lib/notFound.js";
import { usePullRefresh } from "../../../src/lib/usePullRefresh.js";
function memberView(m) {
  return {
    id: m?.id,
    name: m?.name || m?.displayName || m?.id,
    icon: m?.icon || m?.profile?.icon || null,
  };
}

export default function CircleDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const insets = useSafeAreaInsets();
  const ink = useInk();
  const { t } = useTranslation();

  const [circle, setCircle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const staffRole = useStaffRole();
  // Admins and moderators: feature on Discover, manage server circles.
  const isAdmin = !!staffRole;

  // Quick-add state
  const [addQuery, setAddQuery] = useState("");
  const [addResults, setAddResults] = useState([]);
  const [addSearching, setAddSearching] = useState(false);
  const [addingId, setAddingId] = useState(null);
  const addDebounceRef = useRef(null);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!client || !id) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await client.feeds.getCircle({ circleId: String(id) });
      setCircle(res?.item || res?.circle || res || null);
    } catch (e) {
      setError(loadErrorMessage(e, t, { id: String(id), kind: "circle", fallback: t("circle.loadFailed") }));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  const reloadQuiet = useCallback(() => load({ quiet: true }), [load]);
  const { refreshing, onRefresh } = usePullRefresh(reloadQuiet);

  const ownerId = circle?.actorId || circle?.actor?.id;
  const isOwner = !!account?.id && ownerId === account.id;
  // System circles (Following, All Following, Groups, Blocked, Muted) are
  // fixed identity, not user content — never deletable, no compose FAB.
  // Name/description/icon editing is locked on the Edit screen itself.
  const isSystem = circle?.type === "System";
  // System-managed circles (Blocked/Muted/Groups) shouldn't get the friendly
  // "find people to add" nudge — it makes no sense on a block list.
  const isSystemManaged =
    isSystem && ["Blocked", "Muted", "Groups"].includes(circle?.name);
  // Admins manage this server's own circles (owned by "@<domain>") as if
  // they were the owner -- except its System circles (Blocked, Defederated,
  // admins, moderators), which have their own admin screens.
  const ownDomain = account?.id?.split("@")[2];
  const isServerCircle = !!ownDomain && ownerId === `@${ownDomain}`;
  const canManage = isOwner || (!!isAdmin && isServerCircle && !isSystem);
  // Moderators add and edit server circles but don't delete them.
  const canDelete = !isSystem && (isOwner || (staffRole === "admin" && isServerCircle));
  const owner = circle?.actor || (ownerId ? { id: ownerId } : null);
  const members = Array.isArray(circle?.members)
    ? circle.members.map(memberView)
    : [];
  const visibility = circleVisibilityText(t, circle?.to, account?.server);

  // Open a member's profile. A bare "@domain" is a server (one @); a
  // "@user@domain" is a person (two @).
  function openMember(id) {
    if (typeof id !== "string") return;
    const isServer = id.startsWith("@") && !id.slice(1).includes("@");
    router.push(
      isServer
        ? `/server/${encodeURIComponent(id.slice(1))}`
        : `/user/${encodeURIComponent(id)}`
    );
  }

  function confirmDelete() {
    Alert.alert(
      t("circle.deleteTitle"),
      t("circle.deleteBody", { name: circle?.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: handleDelete },
      ],
      { cancelable: true }
    );
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    try {
      await client.activities.deleteCircle({ circleId: String(id) });
      router.back();
    } catch (e) {
      setDeleting(false);
      Alert.alert(t("circle.deleteFailed"), e?.message || t("post.pleaseTryAgain"));
    }
  }

  // Debounced user search for the quick-add bar.
  useEffect(() => {
    clearTimeout(addDebounceRef.current);
    const q = addQuery.trim();
    if (q.length < 2) {
      setAddResults([]);
      setAddSearching(false);
      return;
    }
    // Don't fire on partial federated handles like @user@incomplete
    const parts = q.replace(/^@/, "").split("@");
    if (parts.length === 2 && !parts[1].includes(".")) return;

    addDebounceRef.current = setTimeout(async () => {
      setAddSearching(true);
      try {
        const res = await client.feeds.http.get("/users/search", { params: { q } });
        setAddResults((res?.orderedItems || res?.items || []).map(memberView));
      } catch {
        setAddResults([]);
      } finally {
        setAddSearching(false);
      }
    }, 350);
    return () => clearTimeout(addDebounceRef.current);
  }, [addQuery, client]);

  async function handleAddMember(m) {
    if (addingId) return;
    setAddingId(m.id);
    try {
      await client.activities.addToCircle({ circleId: String(id), members: [m] });
      setCircle((c) =>
        c
          ? {
              ...c,
              members: [...(c.members || []), m],
              memberCount: (c.memberCount || 0) + 1,
            }
          : c
      );
      setAddQuery("");
      setAddResults([]);
    } catch (e) {
      Alert.alert(t("circle.addMemberFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setAddingId(null);
    }
  }

  async function doRemoveMember(memberId) {
    if (removingId) return;
    setRemovingId(memberId);
    try {
      await client.activities.removeFromCircle({
        circleId: String(id),
        memberId,
      });
      setCircle((c) =>
        c
          ? {
              ...c,
              members: (c.members || []).filter((m) => m.id !== memberId),
              memberCount: Math.max(0, (c.memberCount || 1) - 1),
            }
          : c
      );
    } catch (e) {
      Alert.alert(t("circle.removeMemberFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setRemovingId(null);
    }
  }

  // Removing someone from Blocked = unblocking them — a real, meaningful
  // action, so it gets a confirmation instead of firing on tap like a normal
  // circle's member removal does. account (Redux' selectActiveAccount) is a
  // minimal { id, username, server, baseUrl, profile, addedAt } — it does NOT
  // carry blocked/muted circle ids, those live on the auth client's cached
  // user object instead.
  function removeMember(member) {
    const authUser = client?.auth?.getUser?.();
    if (circle?.id !== authUser?.blocked) {
      doRemoveMember(member.id);
      return;
    }
    const isServer = /^@[^@]+$/.test(member.id);
    Alert.alert(
      t("circle.unblockTitle"),
      isServer
        ? t("circle.unblockServerBody", { domain: member.id.slice(1) })
        : t("circle.unblockUserBody", { name: member.name ?? member.id }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("circle.unblockConfirm"), style: "destructive", onPress: () => doRemoveMember(member.id) },
      ],
      { cancelable: true }
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={circle?.name || t("circle.circle")} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: (insets.bottom || 0) + (isOwner ? 100 : 40) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <Spinner centered />
        ) : error ? (
          <View className="items-center">
            <ErrorState message={error} onRetry={load} />
            <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : circle ? (
          <>
            {/* Header */}
            <View className="px-5 pt-4 pb-5  ">
              <View className="flex-row items-center">
                <CircleAvatar
                  circle={circle}
                  size={60}
                  baseUrl={account?.baseUrl}
                />
                <View className="flex-1 ms-4 min-w-0">
                  <Text
                    accessibilityRole="header"
                    className="font-ui text-2xl text-base-content leading-tight"
                    style={dirStyle(circle.name)}
                  >
                    {circle.name}
                  </Text>
                  <Text className="font-ui text-[11px] uppercase tracking-[0.16em] text-base-content/55 mt-1">
                    {visibility}
                    {typeof circle.memberCount === "number"
                      ? ` · ${t("common.members", { count: circle.memberCount })}`
                      : ""}
                  </Text>
                </View>
              </View>

              {circle.summary ? (
                <Text className="font-ui text-base text-base-content/80 leading-relaxed mt-4" style={dirStyle(circle.summary)}>
                  {circle.summary}
                </Text>
              ) : null}

              {/* Owner card — between the header and the action bar */}
              {owner ? (
                <Pressable
                  onPress={() =>
                    owner.id &&
                    router.push(`/user/${encodeURIComponent(owner.id)}`)
                  }
                  android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                  accessibilityRole="button"
                  accessibilityLabel={t("circle.a11y.owner", {
                    name: owner.name || owner.id,
                  })}
                  className="flex-row items-center mt-5"
                >
                  <Avatar actor={owner} size={40} baseUrl={account?.baseUrl} />
                  <View className="flex-1 ms-3 min-w-0">
                    <Text className="font-ui uppercase tracking-[0.18em] text-[10px] text-base-content/45 mb-0.5">
                      {t("group.owner")}
                    </Text>
                    <Text
                      className="font-ui text-base text-base-content"
                      numberOfLines={1}
                      style={dirStyle(owner.name || owner.id)}
                    >
                      {owner.name || owner.id}
                    </Text>
                    <Text
                      className="font-ui text-xs text-base-content/55"
                      numberOfLines={1}
                    >
                      {owner.id}
                    </Text>
                  </View>
                </Pressable>
              ) : null}

              {/* Actions */}
              <View
                className="flex-row items-center mt-5 flex-wrap"
                style={{ gap: 10 }}
              >
                <Pressable
                  onPress={() =>
                    router.push(
                      `/feed?view=${encodeURIComponent(String(id))}`
                    )
                  }
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  accessibilityRole="button"
                  className="flex-row items-center   px-3 py-2"
                >
                  <Newspaper
                    size={13}
                    color={ink(0.85)}
                    strokeWidth={1.75}
                  />
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                    {t("circle.viewFeed")}
                  </Text>
                </Pressable>
                {canManage ? (
                  <>
                    <Pressable
                      onPress={() =>
                        router.push(
                          `/circle/${encodeURIComponent(String(id))}/edit`
                        )
                      }
                      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                      accessibilityRole="button"
                      className="flex-row items-center   px-3 py-2"
                    >
                      <Pencil
                        size={13}
                        color={ink(0.85)}
                        strokeWidth={1.75}
                      />
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                        {t("common.edit")}
                      </Text>
                    </Pressable>
                    {/* System circles are fixed identity — never deletable. */}
                    {canDelete ? (
                      <Pressable
                        onPress={confirmDelete}
                        disabled={deleting}
                        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                        accessibilityRole="button"
                        className="flex-row items-center   px-3 py-2"
                      >
                        <Trash2 size={13} color="#CC272E" strokeWidth={1.75} />
                        <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-error ms-1.5">
                          {deleting ? t("common.deleting") : t("common.delete")}
                        </Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
                {account?.id ? (
                  <>
                    <CopyCircleMenu circle={circle} />
                    <CircleHeartButton circle={circle} client={client} />
                  </>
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

            {/* Quick-add bar — owner only */}
            {canManage ? (
              <View className="px-5 pt-4 pb-3  ">
                <Text
                  accessibilityRole="header"
                  className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50 mb-2"
                >
                  {t("circle.addMemberHeading")}
                </Text>
                <TextInput
                  value={addQuery}
                  onChangeText={setAddQuery}
                  accessibilityLabel={t("circle.addMemberHeading")}
                  placeholder={t("circle.addMemberPlaceholder")}
                  placeholderTextColor={ink(0.35)}
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
                />
                {addSearching ? (
                  <View className="py-3 items-start">
                    <Spinner size="sm" />
                  </View>
                ) : addResults.length > 0 ? (
                  <View className="  ">
                    {addResults.map((m) => {
                      const already = members.some((mem) => mem.id === m.id);
                      return (
                        <Pressable
                          key={m.id}
                          onPress={() => !already && handleAddMember(m)}
                          disabled={already || addingId === m.id}
                          android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                          accessibilityRole="button"
                          accessibilityState={{
                            disabled: already || addingId === m.id,
                            busy: addingId === m.id,
                          }}
                          className="flex-row items-center px-3 py-2.5  "
                        >
                          <Avatar actor={m} size={30} baseUrl={account?.baseUrl} />
                          <View className="flex-1 ms-3 min-w-0">
                            <Text
                              className="font-ui text-sm text-base-content"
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
                          {addingId === m.id ? (
                            <Spinner size="sm" />
                          ) : (
                            <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/45 ms-2">
                              {already ? t("circle.added") : t("common.add")}
                            </Text>
                          )}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Members */}
            <View className="px-5 pt-5">
              <Text
                accessibilityRole="header"
                className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50 mb-3"
              >
                {members.length
                  ? t("circle.membersWithCount", { count: members.length })
                  : t("circle.members")}
              </Text>

              {members.length === 0 ? (
                isOwner && !isSystemManaged ? (
                  <View>
                    <Text className="font-ui text-sm text-base-content/80 leading-6 mb-3">
                      {t("circle.emptyIntro")}
                    </Text>
                    <Text className="font-ui text-sm text-base-content/70 leading-6">
                      <Trans
                        i18nKey="circle.emptyFind"
                        components={{
                          community: (
                            <Text
                              className="text-primary font-bold"
                              accessibilityRole="link"
                              onPress={() => router.push("/(tabs)/feed?view=all")}
                            />
                          ),
                          discover: (
                            <Text
                              className="text-primary font-bold"
                              accessibilityRole="link"
                              onPress={() => router.push("/feed?view=discover")}
                            />
                          ),
                        }}
                      />
                    </Text>
                    <Text className="font-ui text-xs text-base-content/50 leading-5 mt-3">
                      {t("circle.emptyTip")}
                    </Text>
                  </View>
                ) : (
                  <Text className="font-ui text-sm text-base-content/55 leading-6">
                    {canManage
                      ? t("circle.noMembers")
                      : t("circle.membersPrivate")}
                  </Text>
                )
              ) : (
                members.map((m) => (
                  <View
                    key={m.id}
                    className="flex-row items-center py-3  "
                  >
                    <Pressable
                      onPress={() => openMember(m.id)}
                      android_ripple={{ color: "rgba(0,0,0,0.04)" }}
                      accessibilityRole="button"
                      accessibilityLabel={t("circle.a11y.openMember", { name: m.name })}
                      className="flex-1 flex-row items-center min-w-0"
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
                    </Pressable>
                    {canManage ? (
                      <Pressable
                        onPress={() => removeMember(m)}
                        disabled={removingId === m.id}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t("circle.a11y.removeMember", { name: m.name })}
                        accessibilityState={{
                          disabled: removingId === m.id,
                          busy: removingId === m.id,
                        }}
                        android_ripple={{
                          color: "rgba(0,0,0,0.06)",
                          borderless: true,
                        }}
                        className="ms-2 p-1"
                      >
                        {removingId === m.id ? (
                          <Spinner size="sm" />
                        ) : (
                          <X
                            size={18}
                            color={ink(0.45)}
                            strokeWidth={1.75}
                          />
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* FAB — only the circle owner can post to their own circle; posting
          "to" a Blocked/Muted circle is meaningless, so skip it for System. */}
      {isOwner && !isSystem ? (
        <Pressable
          onPress={() =>
            router.push(
              `/compose?to=${encodeURIComponent(String(id))}&toName=${encodeURIComponent(circle?.name || "")}`
            )
          }
          style={{ bottom: (insets.bottom || 0) + 32, end: 20 }}
          className="absolute w-14 h-14 bg-primary   items-center justify-center"
          android_ripple={{ color: "rgba(255,255,255,0.15)" }}
          accessibilityRole="button"
          accessibilityLabel={t("circle.a11y.postTo", { name: circle?.name || "" })}
        >
          <Text
            accessible={false}
            className="text-primary-content text-3xl leading-none mt-[-2px]"
          >
            +
          </Text>
        </Pressable>
      ) : null}

      {isAdmin && circle ? (
        <AddToDiscoveryModal
          item={circle}
          refType="Circle"
          visible={discoveryOpen}
          onClose={() => setDiscoveryOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}
