// Home feed — the active account's post timeline.
//
// Posts load page by page via useFeed (GET /posts through @kowloon/client).
// Cards show previews only; tapping a card opens the post detail screen.

import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { PostCard } from "../../src/components/posts/PostCard.jsx";
import { Avatar } from "../../src/components/posts/Avatar.jsx";
import { FeedHeader } from "../../src/components/posts/FeedHeader.jsx";
import { UserMenu } from "../../src/components/UserMenu.jsx";
import { LeftDrawer } from "../../src/components/drawer/LeftDrawer.jsx";
import { TabletColumns } from "../../src/components/layout/TabletColumns.jsx";
import { ComposeFab } from "../../src/components/nav/ComposeFab.jsx";
import { DiscoverFeedItem } from "../../src/components/discover/DiscoverFeedItem.jsx";
import { Globe, Menu, Search } from "lucide-react-native";
import { useFeed } from "../../src/lib/useFeed.js";
import { useDiscoverFeed } from "../../src/lib/useDiscoverFeed.js";
import { discoverItemKey, isNewcomer } from "@kowloon/client";
import { fetchJoinedGroups } from "../../src/lib/useJoinedGroups.js";
import { consumeFeedRefresh } from "../../src/lib/feedRefreshSignal.js";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { sharedInit } from "../../src/lib/client.js";
import { useInk } from "../../src/lib/useInk.js";
import { useUnreadCount } from "../../src/lib/UnreadCountContext.js";
import { usePersistedFilter } from "../../src/lib/usePersistedFilter.js";
import { resolveImageUrl } from "../../src/lib/resolveImageUrl.js";
import {
  selectActiveAccount,
  updateAccountAndPersist,
} from "../../src/state/accountsSlice.js";

// Order-independent equality for the active-types array ([] === "all").
// Defined at module scope so FlatList gets the same component every render
// (an inline arrow remounts every separator on each feed re-render).
function FeedSeparator() {
  return <View className="h-3" />;
}

function sameTypes(a, b) {
  const x = [...(a || [])].sort();
  const y = [...(b || [])].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

export default function Feed() {
  const router = useRouter();
  const dispatch = useDispatch();
  const account = useSelector(selectActiveAccount);
  const client = useActiveClient();
  const { t } = useTranslation();
  const ink = useInk();
  const { count: unreadCount } = useUnreadCount();
  const params = useLocalSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [serverIcon, setServerIcon] = useState(null);
  // Override the persisted view once when arriving via /feed?view=<key>
  // (e.g. tapping "View posts" on a circle or group detail screen).
  const viewOverrideRef = useRef(null);
  const listRef = useRef(null);
  const backgroundedAtRef = useRef(null);

  // User's server-side filter defaults — used as the fallback for
  // usePersistedFilter on a fresh device (where AsyncStorage is empty for
  // this account). Loaded once when the client is ready.
  const [prefs, setPrefs] = useState(null);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    (async () => {
      let user = client.auth?.getUser?.();
      if (!user) {
        try {
          user = await sharedInit(client);
        } catch {
          user = null;
        }
      }
      if (!cancelled) setPrefs(user?.prefs || {});
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Server icon for the masthead drawer toggle.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    client.feeds
      .getServerInfo()
      .then((info) => {
        if (cancelled || !info?.icon) return;
        setServerIcon(resolveImageUrl(info.icon, client?.http?.baseUrl));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Brand-new users (nobody in Following but themselves) with no saved
  // default view open on Discover. Checked once per account, only when there
  // is no saved default; null = not known yet.
  const [newcomer, setNewcomer] = useState(null);
  useEffect(() => {
    setNewcomer(null);
    if (!client || !prefs) return;
    if (prefs.defaultFeedView) {
      setNewcomer(false);
      return;
    }
    let cancelled = false;
    isNewcomer(client, client.auth?.getUser?.()).then((v) => {
      if (!cancelled) setNewcomer(v);
    });
    return () => {
      cancelled = true;
    };
  }, [client, prefs]);
  // A /feed?view=... link wins over the new-user default.
  const requestedView = typeof params.view === "string" ? params.view : "";

  // Held back until the new-user check is done, so a newcomer's feed doesn't
  // open on Community Posts and then jump.
  const fallbackDefaults = prefs && newcomer !== null
    ? {
        viewKey:
          prefs.defaultFeedView || (newcomer && !requestedView ? "discover" : ""),
        activeTypes: Array.isArray(prefs.defaultPostView)
          ? prefs.defaultPostView
          : [],
      }
    : undefined;

  // Persisted filter state — viewKey (public/server/circleId/groupId) +
  // activeTypes. Falls back to the user's saved server-side defaults on first
  // hydration.
  const {
    hydrated,
    storedDefault,
    viewKey,
    setViewKey,
    activeTypes,
    setActiveTypes,
    defaultView,
    defaultTypes,
    saveDefaultView,
    saveDefaultTypes,
  } = usePersistedFilter(account?.id, fallbackDefaults);

  // If we arrived via `?view=...` (e.g. "View Feed" on a circle/group), apply
  // it once. Gate on `hydrated` so the override runs AFTER the persisted-filter
  // AsyncStorage read — otherwise that late read overwrites viewKey with the
  // last-saved view and the requested one never sticks.
  useEffect(() => {
    if (!hydrated) return;
    const requested = typeof params.view === "string" ? params.view : null;
    if (!requested) return;
    if (viewOverrideRef.current === requested) return;
    viewOverrideRef.current = requested;
    if (requested !== viewKey) setViewKey(requested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.view, hydrated]);

  // A group's feed shows in the main feed only for its MEMBERS (owner rule;
  // the server keeps group posts out of every other feed). Before a group
  // view loads, membership is checked fresh against the viewer's Groups
  // circle -- fresh, not a cached list, so a group you just joined works
  // right away. Not a member (a stale saved view for a group you left, or a
  // /feed?view=group:... link) -> fall back to Community Posts, and if you
  // arrived via the link, open the group's page instead.
  const isGroupView = typeof viewKey === "string" && viewKey.startsWith("group:");
  const isDiscoverView = viewKey === "discover";
  // The saved default is known: stored on this device, or the server prefs +
  // new-user check have landed (or a ?view= link chose the view).
  const defaultResolved =
    storedDefault || !!requestedView || (prefs !== null && newcomer !== null);
  const [groupGate, setGroupGate] = useState({ key: null, ok: false });
  const groupConfirmed = isGroupView && groupGate.key === viewKey && groupGate.ok;
  useEffect(() => {
    // Re-checked every time the view switches to a group (deps below).
    if (!isGroupView) {
      setGroupGate((g) => (g.key ? { key: null, ok: false } : g));
      return;
    }
    if (!hydrated || !client) return;
    let cancelled = false;
    const key = viewKey;
    fetchJoinedGroups(client)
      .then((groups) => {
        if (cancelled) return;
        if (groups.some((g) => g.id === key)) {
          setGroupGate({ key, ok: true });
          return;
        }
        const fromLink = viewOverrideRef.current === key;
        setViewKey(defaultView && defaultView !== key ? defaultView : "all");
        if (fromLink) router.push(`/group/${encodeURIComponent(key)}`);
      })
      // Couldn't check (offline): show nothing rather than guess.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, client, viewKey, isGroupView]);

  // Changing the view/filter is ephemeral — it no longer touches the saved
  // default. Only the explicit "set as default" actions persist.
  function handleViewChange(v) {
    setViewKey(v);
  }

  function handleSetTypes(types) {
    setActiveTypes(types);
  }

  // Explicit, independent "set current as default": persists locally (via the
  // hook) and to server prefs so it follows the account across devices. Each
  // axis writes only its own pref (the Update handler merges prefs).
  function handleSetDefaultView() {
    const v = saveDefaultView();
    client?.activities
      ?.updateProfile({ updates: { prefs: { defaultFeedView: v } } })
      .catch(() => {});
  }

  function handleSetDefaultTypes() {
    const t = saveDefaultTypes();
    client?.activities
      ?.updateProfile({ updates: { prefs: { defaultPostView: t } } })
      .catch(() => {});
  }

  const isViewDefault = viewKey === defaultView;
  const isTypesDefault = sameTypes(activeTypes, defaultTypes);

  const {
    posts,
    loading,
    loadingMore,
    refreshing,
    error,
    refresh,
    loadMore,
    removePost,
  } = useFeed({
    viewKey,
    activeTypes,
    accountId: account?.id,
    // Don't fetch until the persisted filter has loaded -- an early "all"
    // fetch used to land in the restored circle/group view.
    enabled:
      hydrated &&
      !isDiscoverView &&
      defaultResolved &&
      (!isGroupView || groupConfirmed),
  });

  // The Discover view has its own source (GET /discover/feed): a shuffled
  // mix of posts, groups, circles, people and media rows.
  const discover = useDiscoverFeed({
    enabled: hydrated && isDiscoverView,
    accountId: account?.id,
  });

  // Stable renderItem: removePost is a stable useCallback in useFeed, and
  // PostCard calls onRemove(post.id) itself, so no per-item closure is made.
  const renderPost = useCallback(
    ({ item }) => <PostCard post={item} onRemove={removePost} />,
    [removePost]
  );
  const removeDiscoverPost = discover.removePost;
  const renderDiscoverItem = useCallback(
    ({ item }) => <DiscoverFeedItem item={item} onRemove={removeDiscoverPost} />,
    [removeDiscoverPost]
  );
  // One list, two sources.
  const list = isDiscoverView
    ? {
        data: discover.items,
        keyExtractor: discoverItemKey,
        renderItem: renderDiscoverItem,
        loading: discover.loading,
        loadingMore: discover.loadingMore,
        refreshing: discover.refreshing,
        error: discover.error ? t("discoverFeed.loadFailed") : null,
        refresh: discover.refresh,
        loadMore: discover.loadMore,
        empty: t("discoverFeed.emptyPullToRefresh"),
      }
    : {
        data: posts,
        keyExtractor: (p) => p.id,
        renderItem: renderPost,
        loading,
        loadingMore,
        refreshing,
        error,
        refresh,
        loadMore,
        empty: t("feed.emptyPullToRefresh"),
      };

  // Backfill the server's display name onto the account the first time we
  // have a client for it. Accounts created before this field existed (and
  // any new login) get it filled in here, cached so later mounts skip it.
  useEffect(() => {
    if (!account || account.serverName || !client) return;
    let cancelled = false;
    client.feeds
      .getServerInfo()
      .then((info) => {
        if (!cancelled && info?.name) {
          dispatch(updateAccountAndPersist(account.id, { serverName: info.name }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [account?.id, account?.serverName, client, dispatch]);

  // Refresh on focus ONLY when something explicitly asked for it (e.g. you just
  // composed a post). Returning from a post detail or another tab preserves the
  // timeline and scroll position — no reload, no jump to top.
  useFocusEffect(
    useCallback(() => {
      if (consumeFeedRefresh()) list.refresh();
    }, [list.refresh])
  );

  // Resume behavior: a quick app-switch preserves the feed, but coming back
  // after a long time away returns you home (default view + filters, scrolled to
  // top). Cold starts already mount to the default, so this only handles warm
  // resumes past the threshold. Tab switches never background the app, so they
  // never trigger this.
  const RESET_AFTER_MS = 30 * 60 * 1000; // 30 minutes
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        backgroundedAtRef.current = Date.now();
      } else if (next === "active") {
        const since = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        if (since && Date.now() - since > RESET_AFTER_MS) {
          setViewKey(defaultView);
          setActiveTypes(defaultTypes);
          listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
          list.refresh();
        }
      }
    });
    return () => sub.remove();
  }, [defaultView, defaultTypes, setViewKey, setActiveTypes, list.refresh]);

  // Belt-and-suspenders — the / redirect handles the no-account case. Run as
  // an effect so we don't trip React's "setState during render" warning by
  // calling router.replace synchronously in the render path.
  useEffect(() => {
    if (!account) router.replace("/welcome");
  // router is a stable API object, not reactive state — including it causes
  // this effect to re-fire every render and rapid-navigate on iOS dev client.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  if (!account) return null;

  return (
    <View className="flex-1 bg-base-100">
      {/* Masthead — white. Hamburger opens the drawer; the account avatar opens
          the account menu. The server icon + name is just branding now. */}
      <SafeAreaView edges={["top"]} className="bg-base-100 border-b border-base-300">
        <View className="px-5 pt-2 pb-3 flex-row items-center">
          <Pressable
            onPress={() => setDrawerOpen(true)}
            hitSlop={8}
            android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
            className="-ms-1 me-2 p-1"
            accessibilityRole="button"
            accessibilityLabel={t("a11y.openMenu")}
            accessibilityState={{ expanded: drawerOpen }}
          >
            <Menu size={24} color={ink(0.85)} strokeWidth={1.9} />
          </Pressable>
          <View className="flex-row items-center flex-1 min-w-0 me-3">
            <View className="w-6 h-6 items-center justify-center overflow-hidden me-2.5 bg-base-200">
              {serverIcon ? (
                <Image
                  source={{ uri: serverIcon }}
                  style={{ width: 24, height: 24 }}
                  resizeMode="cover"
                />
              ) : (
                <Globe size={15} color={ink(0.7)} strokeWidth={1.75} />
              )}
            </View>
            <Text
              className="font-ui text-xl tracking-tight text-base-content flex-1"
              numberOfLines={1}
            >
              {account.serverName || account.server}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push("/search")}
            hitSlop={8}
            android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
            className="w-9 h-9 items-center justify-center me-1"
            accessibilityRole="button"
            accessibilityLabel={t("common.search")}
          >
            <Search size={20} color={ink(0.85)} strokeWidth={1.9} />
          </Pressable>
          <Pressable
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
            android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
            accessibilityRole="button"
            accessibilityLabel={t("a11y.userMenu")}
            accessibilityState={{ expanded: menuOpen }}
            accessibilityValue={
              unreadCount > 0
                ? { text: t("a11y.notificationCount", { count: unreadCount }) }
                : undefined
            }
          >
            <View className="relative">
              <Avatar
                actor={{
                  name: account.profile?.name || account.username,
                  icon: account.profile?.icon || null,
                  id: account.id,
                }}
                size={38}
                baseUrl={account.baseUrl}
              />
              {unreadCount > 0 ? (
                <View className="absolute -top-1 -end-1 bg-accent   min-w-[20px] h-5 items-center justify-center px-1">
                  <Text className="font-ui text-[10px] font-bold text-accent-content">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>
      </SafeAreaView>

      <LeftDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <UserMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />

      <TabletColumns overlay={<ComposeFab />}>
      {/* Filter header — view picker (Public / Server / Circle) + type filter */}
      <FeedHeader
        viewKey={viewKey}
        onViewChange={handleViewChange}
        activeTypes={activeTypes}
        onSetTypes={handleSetTypes}
        isViewDefault={isViewDefault}
        isTypesDefault={isTypesDefault}
        onSetDefaultView={handleSetDefaultView}
        onSetDefaultTypes={handleSetDefaultTypes}
        onShuffle={() => {
          listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
          discover.refresh();
        }}
      />

      <FlatList
        ref={listRef}
        className="flex-1"
        data={list.data}
        keyExtractor={list.keyExtractor}
        renderItem={list.renderItem}
        ItemSeparatorComponent={FeedSeparator}
        // Bound the mounted window: long feeds otherwise keep every rich card
        // (images, HTML, embeds) alive. Clipping is Android-only -- on iOS it
        // can blank cells.
        windowSize={7}
        maxToRenderPerBatch={6}
        removeClippedSubviews={Platform.OS === "android"}
        refreshControl={
          // On Discover a pull is a new shuffle.
          <RefreshControl refreshing={list.refreshing} onRefresh={list.refresh} />
        }
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.6}
        ListEmptyComponent={
          list.loading || (!isDiscoverView && !defaultResolved) ? (
            <View className="py-20 items-center">
              <ActivityIndicator accessibilityLabel={t("common.loading")} />
            </View>
          ) : list.error ? (
            <View className="px-6 py-20 items-center">
              <Text className="font-ui text-base text-error text-center mb-4">
                {list.error}
              </Text>
              <Pressable
                onPress={list.refresh}
                className="  px-5 py-2.5"
                accessibilityRole="button"
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-xs text-base-content">
                  {t("feed.retry")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="px-6 py-20 items-center">
              <Text className="font-ui text-base text-base-content/60 text-center">
                {list.empty}
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          list.loadingMore ? (
            <View className="py-6 items-center">
              <ActivityIndicator accessibilityLabel={t("common.loading")} />
            </View>
          ) : null
        }
      />
      </TabletColumns>
    </View>
  );
}
