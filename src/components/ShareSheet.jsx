// ShareSheet -- what you see when you share something INTO Kowloon from
// another app (Feedly, a browser, Photos...).
//
// Why a sheet and not an automatic jump to a screen: the old design
// (ShareIntentRouter, issue #86) navigated to the composer by itself as soon
// as a share arrived. On Android that navigation, fired from a background
// effect rather than a touch, was silently ignored most of the time -- twelve
// different fixes failed. The SAME router.push() fired from a tap worked
// every time. So this never navigates on its own: it shows a panel over
// whatever screen is up, and the person's tap on a choice does the push.
//
// NOT a react-native <Modal>. On Android a Modal is a separate Dialog window
// tied to one Activity, and a share briefly creates a second, throwaway
// Activity (see src/lib/singleRoot.js). Depending on timing the Dialog was
// built on the throwaway one (never shown) or dismissed when it was destroyed
// (sheet flashes, then vanishes). A plain absolute-fill View inside the app's
// own root view has no Activity of its own, so neither can happen.
//
// Mounted at the root (app/_layout.js, after the Stack) so it covers every
// screen. Shown only once signed in and the navigator is up; a share that
// arrives while signed out simply waits (ShareIntentProvider has
// resetOnBackground:false) and the sheet appears after sign-in.
//
//   URL   -> Create a Link post | Save as a bookmark
//   text  -> straight to the composer (Note, text prefilled), no sheet
//   files -> straight to the composer (Media, attached), no sheet

import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { useSelector } from "react-redux";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, usePathname } from "expo-router";
import { Image } from "expo-image";
import { useShareIntentContext } from "expo-share-intent";
import { Bookmark as BookmarkIcon, ChevronRight, Image as ImageIcon, Link2, PenLine, X } from "lucide-react-native";

import { setPendingShare } from "../lib/pendingShare.js";
import { clearShare, useShare } from "../lib/shareStore.js";
import { useNavigatorReady } from "../lib/navigatorReady.js";
import { selectAccounts, selectAccountsStatus } from "../state/accountsSlice.js";
import { useInk } from "../lib/useInk.js";
import { dirStyle } from "../lib/textDirection.js";
import { Mirror } from "../lib/direction.js";
const URL_RE = /https?:\/\/\S+/i;

// What was shared, in one shape.
export function describeShare(si) {
  if (!si) return null;
  const text = typeof si.text === "string" ? si.text : "";
  const url = si.webUrl || (text.match(URL_RE) || [])[0] || null;
  if (url) return { kind: "url", url, text };
  if (Array.isArray(si.files) && si.files.length) return { kind: "files", files: si.files };
  if (text.trim()) return { kind: "text", text };
  return null;
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return String(url || "").replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  }
}

function Choice({ icon, title, subtitle, onPress, testID }) {
  const ink = useInk();
  return (
    <Pressable
      testID={testID}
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
        {subtitle ? (
          <Text className="font-ui text-xs text-base-content/55 mt-0.5" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Mirror><ChevronRight size={18} color={ink(0.35)} strokeWidth={2} /></Mirror>
    </Pressable>
  );
}

function Preview({ share }) {
  const { t } = useTranslation();
  if (share.kind === "url") {
    return (
      <View className="bg-field px-4 py-3 mb-5">
        <Text className="font-ui text-[10px] uppercase tracking-[0.16em] text-base-content/45 mb-1">
          {t("postTypes.Link")}
        </Text>
        <Text className="font-ui text-sm text-base-content" numberOfLines={2}>
          {share.url}
        </Text>
        <Text className="font-ui text-xs text-base-content/45 mt-1">{hostOf(share.url)}</Text>
      </View>
    );
  }
  if (share.kind === "text") {
    return (
      <View className="bg-field px-4 py-3 mb-5">
        <Text className="font-ui text-sm text-base-content" numberOfLines={4}>
          {share.text}
        </Text>
      </View>
    );
  }
  const images = share.files.filter((f) => String(f.mimeType || "").startsWith("image/"));
  return (
    <View className="mb-5">
      <View className="flex-row" style={{ gap: 6 }}>
        {images.slice(0, 4).map((f) => (
          <Image
            key={f.path}
            source={{ uri: f.path }}
            style={{ width: 64, height: 64 }}
            accessible={false}
            contentFit="cover"
          />
        ))}
      </View>
      <Text className="font-ui text-xs text-base-content/55 mt-2">
        {t("bookmark.shareIn.fileCount", { count: share.files.length })}
      </Text>
    </View>
  );
}

export function ShareSheet() {
  // The share comes from a module-level store, NOT the per-root
  // useShareIntentContext() state -- see src/lib/shareStore.js.
  const shareIntent = useShare();
  const { resetShareIntent } = useShareIntentContext();
  const { t } = useTranslation();
  const ink = useInk();

  const status = useSelector(selectAccountsStatus);
  const accounts = useSelector(selectAccounts);
  const navigatorReady = useNavigatorReady();
  const signedIn = status !== "idle" && status !== "loading" && accounts.length > 0;

  const share = shareIntent && signedIn && navigatorReady ? describeShare(shareIntent) : null;

  // Photos/files and plain text have only ONE thing to do -- start a post --
  // so skip the sheet and go straight to the composer. A link keeps the
  // sheet (post vs bookmark is a real choice). Wait until we're off the "/"
  // boot route, so app/index.js's <Redirect> to /feed can't land on top of
  // the composer. (Navigating without a tap used to fail on Android; that was
  // the second-React-root bug fixed by src/lib/singleRoot.js, not a rule.)
  const pathname = usePathname();
  const direct = share && share.kind !== "url" && pathname && pathname !== "/";
  useEffect(() => {
    if (!direct) return;
    if (share.kind === "files") postFiles();
    else postText();
  }, [direct]);

  // Android back button cancels the sheet (a Modal did this via
  // onRequestClose; a plain overlay has to ask for it).
  useEffect(() => {
    if (!share) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      finish();
      return true;
    });
    return () => sub.remove();
  }, [share]);

  // Done with this share (acted on or cancelled): clear it, which closes the
  // sheet. Android's "reopen from Recents" replay of an old share is dropped
  // natively (patches/expo-share-intent+8.0.1.patch); if one ever slipped
  // through, it would only show this sheet again, never post anything.
  function finish() {
    clearShare();
    try { resetShareIntent?.(); } catch {}
  }

  // Every navigation below runs inside onPress -- see the header comment.
  function go(href) {
    router.push(href);
    finish();
  }

  function postLink() {
    // Feedly and browsers often send "Article title https://..." -- keep the
    // title part as the Link post's title.
    const title = share.text.replace(share.url, "").replace(/\s+/g, " ").trim();
    go(
      `/compose?type=Link&href=${encodeURIComponent(share.url)}` +
        (title ? `&title=${encodeURIComponent(title)}` : "")
    );
  }
  function bookmarkLink() {
    go(`/share?url=${encodeURIComponent(share.url)}&mode=bookmark`);
  }
  function postText() {
    setPendingShare({ kind: "text", text: share.text });
    go("/compose?fromShare=1");
  }
  function postFiles() {
    setPendingShare({
      kind: "files",
      files: share.files.map((f) => ({ uri: f.path, name: f.fileName, mimeType: f.mimeType })),
    });
    go("/compose?fromShare=1");
  }

  if (!share || share.kind !== "url") return null;

  const onLight = "#FAF4E8";
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 1000, elevation: 1000 }]}>
      <Pressable className="flex-1 bg-black/40 justify-end" onPress={finish} accessible={false}>
        <Pressable onPress={() => {}} accessible={false}>
          <SafeAreaView edges={["bottom"]} className="bg-base-100">
            <View className="flex-row items-center justify-between px-5 pt-4 pb-3">
              <Text className="font-ui text-lg text-base-content" accessibilityRole="header">
                {t("composer.shareTitle")}
              </Text>
              <Pressable
                onPress={finish}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t("common.cancel")}
              >
                <X size={22} color={ink(0.6)} strokeWidth={2} />
              </Pressable>
            </View>
            <View className="px-5 pb-4">
              <Preview share={share} />
              {share.kind === "url" ? (
                <>
                  <Choice
                    testID="share-link-post"
                    icon={<Link2 size={20} color={onLight} strokeWidth={1.75} />}
                    title={t("composer.shareAsLink")}
                    subtitle={t("bookmark.shareIn.linkHint")}
                    onPress={postLink}
                  />
                  <Choice
                    testID="share-bookmark"
                    icon={<BookmarkIcon size={20} color={onLight} strokeWidth={1.75} />}
                    title={t("composer.shareAsBookmark")}
                    subtitle={t("bookmark.shareIn.bookmarkHint")}
                    onPress={bookmarkLink}
                  />
                </>
              ) : share.kind === "text" ? (
                <Choice
                  testID="share-text-post"
                  icon={<PenLine size={20} color={onLight} strokeWidth={1.75} />}
                  title={t("bookmark.shareIn.writePost")}
                  subtitle={t("bookmark.shareIn.writePostHint")}
                  onPress={postText}
                />
              ) : (
                <Choice
                  testID="share-files-post"
                  icon={<ImageIcon size={20} color={onLight} strokeWidth={1.75} />}
                  title={t("bookmark.shareIn.postFiles")}
                  subtitle={t("bookmark.shareIn.postFilesHint")}
                  onPress={postFiles}
                />
              )}
              <Pressable onPress={finish} className="self-center py-3" accessibilityRole="button">
                <Text className="font-ui uppercase tracking-widest text-xs text-base-content/50">
                  {t("common.cancel")}
                </Text>
              </Pressable>
            </View>
          </SafeAreaView>
        </Pressable>
      </Pressable>
    </View>
  );
}
