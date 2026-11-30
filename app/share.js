// Share chooser (issue #82) — a Link post or a private bookmark for a shared
// URL. ShareSheet (the panel shown when something is shared into Kowloon) now
// makes that choice itself and comes here with ?mode=bookmark to open the
// bookmark editor straight away; closing it goes back.

import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Bookmark as BookmarkIcon, ChevronRight, Link2, X } from "lucide-react-native";

import { BookmarkComposer } from "../src/components/bookmarks/BookmarkComposer.jsx";
import { useActiveClient } from "../src/lib/useActiveClient.js";
import { useInk } from "../src/lib/useInk.js";
import { useTranslation } from "react-i18next";
import { dirStyle } from "../src/lib/textDirection.js";
import { Mirror } from "../src/lib/direction.js";
function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return String(url || "").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

function Choice({ icon, title, subtitle, onPress }) {
  const ink = useInk();
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      className="flex-row items-center bg-field px-4 py-4 mb-3"
      accessibilityRole="button"
    >
      <View className="bg-secondary items-center justify-center" style={{ width: 44, height: 44 }}>
        {icon}
      </View>
      <View className="flex-1 ms-3 min-w-0">
        <Text className="font-ui text-base text-base-content font-bold" style={dirStyle(title)}>{title}</Text>
        <Text className="font-ui text-xs text-base-content/55 mt-0.5" numberOfLines={2}>
          {subtitle}
        </Text>
      </View>
      <Mirror><ChevronRight size={18} color={ink(0.35)} strokeWidth={2} /></Mirror>
    </Pressable>
  );
}

export default function ShareChooser() {
  const params = useLocalSearchParams();
  const shared = typeof params.url === "string" ? params.url : Array.isArray(params.url) ? params.url[0] : "";
  const client = useActiveClient();
  const currentUser = client?.auth?.getUser?.() || null;
  const direct = params.mode === "bookmark";
  const [bookmarking, setBookmarking] = useState(direct);
  const ink = useInk();
  const { t } = useTranslation();

  function dismiss() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/feed");
  }
  function toLink() {
    router.replace(`/compose?type=Link&href=${encodeURIComponent(shared)}`);
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["top", "left", "right"]}>
      {/* Header */}
      <View className="flex-row items-center justify-between px-5 pt-3 pb-4">
        <Text className="font-ui text-lg text-base-content" accessibilityRole="header">
          {t("composer.shareTitle")}
        </Text>
        <Pressable
          onPress={dismiss}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
        >
          <X size={22} color={ink(0.6)} strokeWidth={2} />
        </Pressable>
      </View>

      <View className="px-5">
        {/* Shared link preview */}
        <View className="bg-field px-4 py-3 mb-6">
          <Text className="font-ui text-[10px] uppercase tracking-[0.16em] text-base-content/45 mb-1">
            {t("composer.sharedLink")}
          </Text>
          <Text className="font-ui text-sm text-base-content" numberOfLines={2}>
            {shared || t("composer.noLinkFound")}
          </Text>
          {shared ? (
            <Text className="font-ui text-xs text-base-content/45 mt-1">{hostOf(shared)}</Text>
          ) : null}
        </View>

        {shared ? (
          <>
            <Choice
              icon={<Link2 size={20} color="#FAF4E8" strokeWidth={1.75} />}
              title={t("composer.shareAsLink")}
              subtitle={t("composer.shareAsLinkHint")}
              onPress={toLink}
            />
            <Choice
              icon={<BookmarkIcon size={20} color="#FAF4E8" strokeWidth={1.75} />}
              title={t("composer.shareAsBookmark")}
              subtitle={t("composer.shareAsBookmarkHint")}
              onPress={() => setBookmarking(true)}
            />
          </>
        ) : (
          <Pressable onPress={dismiss} className="self-center py-3" accessibilityRole="button">
            <Text className="font-ui uppercase tracking-widest text-xs text-base-content/50">
              {t("common.close")}
            </Text>
          </Pressable>
        )}
      </View>

      {currentUser ? (
        <BookmarkComposer
          visible={bookmarking}
          onClose={() => (direct ? dismiss() : setBookmarking(false))}
          onSaved={dismiss}
          initialValues={{ href: shared }}
          client={client}
          currentUser={currentUser}
        />
      ) : null}
    </SafeAreaView>
  );
}
