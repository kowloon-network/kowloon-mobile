// User profile — read-only view of a user. Header (avatar, name, handle,
// bio, location, links) plus three tabs (Posts | Circles | Bookmarks). For
// someone else's profile the server lists only their public (and, for a
// viewer on the same server, community) circles.

import { useCallback, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { openExternalUrl } from "../../../src/lib/parseKowloonUrl.js";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link, MapPin } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { AppHeader, HeaderButton } from "../../../src/components/nav/AppHeader.jsx";
import { BookmarkComposer } from "../../../src/components/bookmarks/BookmarkComposer.jsx";
import { BookmarkTree } from "../../../src/components/bookmarks/BookmarkTree.jsx";
import {
  BookmarkActionSheet,
  FolderCreateModal,
} from "../../../src/components/bookmarks/BookmarkActionSheet.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { CircleCard } from "../../../src/components/circles/CircleCard.jsx";
import { ProfileActions } from "../../../src/components/profile/ProfileActions.jsx";
import { HtmlContent } from "../../../src/components/HtmlContent.jsx";
import { PostCard } from "../../../src/components/posts/PostCard.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { resolveImageUrl } from "../../../src/lib/resolveImageUrl.js";
import { selectActiveAccount } from "../../../src/state/accountsSlice.js";
import { useInk } from "../../../src/lib/useInk.js";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { loadErrorMessage, notFoundMessage } from "../../../src/lib/notFound.js";
const TABS = ["posts", "circles", "bookmarks"];

// "https://example.com/about/" -> "example.com/about" for display.
function displayUrl(url) {
  return String(url).replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function TabButton({ label, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      className={`flex-1 py-3 items-center ${
        active ? "  -mb-[2px]" : ""
      }`}
    >
      <Text
        className={`font-ui uppercase tracking-[0.16em] text-[11px] ${
          active ? "text-base-content" : "text-base-content/50"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function UserProfile() {
  const router = useRouter();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const ink = useInk();

  const [user, setUser] = useState(null);
  const [posts, setPosts] = useState([]);
  const [circles, setCircles] = useState([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [notFound, setNotFound] = useState(false);

  const [tab, setTab] = useState("posts");

  // Bookmarks load lazily on tap; the tree owns its own data.
  const treeRef = useRef(null);
  const [menuTarget, setMenuTarget] = useState(null); // { node, onComplete }
  const [composingBookmark, setComposingBookmark] = useState(false);
  const [composingFolder, setComposingFolder] = useState(false);

  const userId = String(id || "");
  const isSelf = !!account?.id && account.id === userId;

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client || !userId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      setNotFound(false);
      try {
        const [userRes, postsRes, circlesRes] = await Promise.all([
          client.feeds.getUser({ userId }),
          client.feeds.getUserPosts({ userId }).catch(() => null),
          client.feeds.getUserCircles({ userId }).catch(() => null),
        ]);
        const found = userRes?.item || userRes?.user || null;
        if (!found) {
          setUser(null);
          setNotFound(true);
          return;
        }
        setUser(found);
        setPosts(postsRes?.orderedItems || postsRes?.items || []);
        setCircles(
          (circlesRes?.orderedItems || circlesRes?.items || []).filter(
            (c) => c?.type !== "System"
          )
        );
        // Bookmarks load lazily inside BookmarkTree; pull-to-refresh
        // (below) tells the tree to reload the root level separately.
      } catch (e) {
        // A 404 means there is no such person: show a not-found state, never
        // a made-up header built from the id in the URL.
        if (e?.statusCode === 404) {
          setUser(null);
          setNotFound(true);
        } else {
          setError(loadErrorMessage(e, t, { kind: "person", fallback: t("profile.loadFailed") }));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, userId, t]
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const name = user?.profile?.name || user?.name || user?.username || userId;
  const description = user?.profile?.description;
  const pronouns = user?.profile?.pronouns;
  const location = user?.profile?.location;
  const urls = user?.profile?.urls || [];
  const featuredImage = resolveImageUrl(
    user?.profile?.featuredImage,
    account?.baseUrl
  );
  // profile.icon is the stored string; the top-level `icon` is the
  // ActivityStreams { type, url } object -- accept either.
  const rawIcon = user?.profile?.icon || user?.icon;
  const me = {
    name,
    icon: typeof rawIcon === "string" ? rawIcon : rawIcon?.url || null,
    id: userId,
  };

  const topHeader = (
    <AppHeader
      back
      title={t("profile.screenTitle")}
      right={
        isSelf ? (
          <HeaderButton
            label={t("common.edit")}
            onPress={() => router.push("/settings/profile")}
          />
        ) : null
      }
    />
  );

  function header() {
    return (
      <View>
        {featuredImage ? (
          <Image
            source={{ uri: featuredImage }}
            style={{ width: "100%", aspectRatio: 3 }}
            className="bg-base-200"
            resizeMode="cover"
            accessible={false}
          />
        ) : null}
        <View className="px-5 pt-2 pb-5  ">
          <View className="flex-row items-start">
            <Avatar actor={me} size={72} baseUrl={account?.baseUrl} />
            <View className="flex-1 ms-4 min-w-0">
              <Text
                className="font-ui text-2xl text-base-content leading-tight"
                numberOfLines={1}
                accessibilityRole="header"
                style={dirStyle(name)}
              >
                {name}
              </Text>
              <Text
                className="font-ui text-xs text-base-content/55 mt-0.5"
                numberOfLines={1}
              >
                {userId}
              </Text>
              {pronouns ? (
                <Text
                  className="font-ui text-xs text-base-content/45 mt-0.5"
                  numberOfLines={1}
                >
                  {pronouns}
                </Text>
              ) : null}
              {location?.name ? (
                <View className="flex-row items-center mt-2">
                  <MapPin
                    size={11}
                    color={ink(0.55)}
                    strokeWidth={1.75}
                  />
                  <Text
                    className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55 ms-1.5 flex-1"
                    numberOfLines={1}
                    style={dirStyle(location.name)}
                  >
                    {location.name}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {description ? (
            <View className="mt-4">
              <HtmlContent html={description} fontSize={15} />
            </View>
          ) : null}

          {/* Profile links, shown in the header (they used to hide in a
              sheet behind an icon in the title bar). */}
          {urls.length > 0 ? (
            <View className="mt-3" style={{ gap: 6 }}>
              {urls.map((url) => (
                <Pressable
                  key={url}
                  onPress={() => openExternalUrl(url).catch(() => {})}
                  hitSlop={4}
                  className="flex-row items-center self-start"
                  accessibilityRole="link"
                  accessibilityLabel={url}
                >
                  <Link size={13} color={ink(0.55)} strokeWidth={1.9} />
                  <Text
                    className="font-ui text-sm text-primary ms-2 flex-shrink"
                    numberOfLines={1}
                  >
                    {displayUrl(url)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Relationship actions — only on someone else's profile. */}
        {!isSelf ? (
          <ProfileActions
            client={client}
            account={account}
            targetId={userId}
            name={name}
          />
        ) : null}

        {/* Tabs */}
        <View className="flex-row  " accessibilityRole="tablist">
          {TABS.map((key) => (
            <TabButton
              key={key}
              label={t(`profile.tabs.${key}`)}
              active={tab === key}
              onPress={() => setTab(key)}
            />
          ))}
        </View>
      </View>
    );
  }

  // Pick the data + renderer + key for the flat-list tabs (posts, circles).
  // Bookmarks goes through a separate ScrollView path below so the tree can
  // own its own lazy-loaded state.
  const view = (() => {
    if (tab === "posts") {
      return {
        data: posts,
        keyExtractor: (p) => p.id,
        renderItem: ({ item }) => <PostCard post={item} />,
        emptyTitle: t("profile.noPosts"),
        emptyBody: isSelf ? t("profile.noPostsSelf") : t("profile.noPostsOther"),
      };
    }
    return {
      data: circles,
      keyExtractor: (c) => c.id,
      renderItem: ({ item }) => (
        <CircleCard
          circle={item}
          serverDomain={account?.server}
          baseUrl={account?.baseUrl}
          onPress={() =>
            router.push(`/circle/${encodeURIComponent(item.id)}`)
          }
        />
      ),
      emptyTitle: isSelf
        ? t("profile.noCirclesSelf")
        : t("profile.noPublicCircles", { name }),
      emptyBody: isSelf ? t("profile.noCirclesSelfBody") : null,
    };
  })();

  function refreshActive() {
    load({ isRefresh: true });
    if (tab === "bookmarks") treeRef.current?.refreshRoot?.();
  }

  // Until the user has loaded, show no header at all: drawing one from the
  // id in the URL made a nonexistent person look real.
  if (loading && !user) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        {topHeader}
        <View className="py-20 items-center">
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  if (notFound) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        {topHeader}
        <View className="py-20 items-center px-6">
          <Text
            className="font-ui text-lg text-base-content/70 text-center mb-2"
            accessibilityRole="header"
          >
            {notFoundMessage(t, { kind: "person" })}
          </Text>
          <Text className="font-ui text-sm text-base-content/55 text-center leading-6 mb-4">
            {t("profile.notFoundBody", { id: userId })}
          </Text>
          <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !user) {
    return (
      <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
        {topHeader}
        <View className="py-20 items-center px-6">
          <Text className="font-ui text-base text-error text-center mb-4">
            {error || t("profile.loadFailed")}
          </Text>
          <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      {topHeader}
      {tab === "bookmarks" ? (
        <ScrollView
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshActive} />
          }
        >
          {header()}
          {isSelf ? (
            <View className="flex-row items-center px-5 py-2   bg-base-200">
              <Pressable
                onPress={() => setComposingBookmark(true)}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                className="px-3 py-1.5   me-2 bg-base-100"
                accessibilityRole="button"
              >
                <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/70">
                  {t("profile.addBookmark")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setComposingFolder(true)}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                className="px-3 py-1.5   bg-base-100"
                accessibilityRole="button"
              >
                <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/70">
                  {t("profile.addFolder")}
                </Text>
              </Pressable>
            </View>
          ) : null}
          <BookmarkTree
            ref={treeRef}
            userId={userId}
            client={client}
            isOwner={isSelf}
            account={account}
            onMenu={setMenuTarget}
          />
        </ScrollView>
      ) : (
        <FlatList
          data={view.data}
          keyExtractor={view.keyExtractor}
          renderItem={view.renderItem}
          ListHeaderComponent={header()}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refreshActive} />
          }
          ListEmptyComponent={
            <View className="px-6 py-16 items-center">
              <Text className="font-ui text-lg text-base-content/70 text-center mb-2">
                {view.emptyTitle}
              </Text>
              {view.emptyBody ? (
                <Text className="font-ui text-sm text-base-content/55 text-center leading-6">
                  {view.emptyBody}
                </Text>
              ) : null}
            </View>
          }
        />
      )}

      <BookmarkActionSheet
        target={menuTarget}
        client={client}
        account={account}
        onClose={() => setMenuTarget(null)}
        onMutated={() => {
          menuTarget?.onComplete?.();
          treeRef.current?.refreshRoot?.();
          setMenuTarget(null);
        }}
      />

      {isSelf ? (
        <>
          <BookmarkComposer
            visible={composingBookmark}
            onClose={() => setComposingBookmark(false)}
            initialValues={{}}
            client={client}
            currentUser={user}
            onSaved={() => {
              treeRef.current?.refreshRoot?.();
              setComposingBookmark(false);
            }}
          />
          <FolderCreateModal
            visible={composingFolder}
            client={client}
            onClose={() => setComposingFolder(false)}
            onCreated={() => {
              treeRef.current?.refreshRoot?.();
              setComposingFolder(false);
            }}
          />
        </>
      ) : null}

    </SafeAreaView>
  );
}
