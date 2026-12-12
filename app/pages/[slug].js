// Page detail — server-authored content page (about, rules, etc.).
//
// Linked from the LeftDrawer's PagesMenu. Reading typography applies to the
// body the same way it does on a post detail.

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSelector } from "react-redux";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  RefreshControl,
} from "react-native";
import { ThemedModal as Modal } from "../../src/components/ui/ThemedModal.jsx";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Link2, Share2, Tag, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../src/components/posts/Avatar.jsx";
import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { Button } from "../../src/components/ui/Button.jsx";
import { Eyebrow } from "../../src/components/ui/Heading.jsx";
import { HtmlContent } from "../../src/components/HtmlContent.jsx";
import { timeAgo } from "../../src/lib/time.js";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { makeEphemeralClient } from "../../src/lib/client.js";
import { inferBaseUrl, isValidDomain } from "../../src/lib/identity.js";
import { selectAccountsStatus } from "../../src/state/accountsSlice.js";
import { useTypography } from "../../src/lib/TypographyContext.js";
import { useInk } from "../../src/lib/useInk.js";
import { dirStyle } from "../../src/lib/textDirection.js";
import { loadErrorMessage } from "../../src/lib/notFound.js";
import { usePullRefresh } from "../../src/lib/usePullRefresh.js";
// Resolve the page's `image` field to a displayable URL — handles file IDs
// (`file:abc@domain`), absolute /files/ paths, and full URLs.
function resolvePageImage(img, client) {
  if (!img) return null;
  if (typeof img !== "string") return null;
  if (img.startsWith("file:")) return client?.files?.serveUrl?.(img) || null;
  const m = img.match(/\/files\/(file:[^?#]+)/);
  if (m) return client?.files?.serveUrl?.(decodeURIComponent(m[1])) || img;
  if (/^https?:\/\//i.test(img)) return img;
  const baseUrl = client?.http?.baseUrl;
  if (baseUrl) return `${baseUrl.replace(/\/$/, "")}/${img.replace(/^\//, "")}`;
  return img;
}

export default function PageDetail() {
  const { t } = useTranslation();
  const router = useRouter();
  const { slug, domain } = useLocalSearchParams();
  const activeClient = useActiveClient();
  const accountsStatus = useSelector(selectAccountsStatus);
  const hydrating = accountsStatus === "idle" || accountsStatus === "loading";
  // Signed out (terms/privacy are reachable before you have an account, e.g.
  // from the register screen's links): there's no account client, so read
  // the page anonymously from the server named in ?domain=. GET /pages/:id
  // needs no auth for public pages. Without this the screen waited for a
  // client that never came -- an endless spinner.
  const client = useMemo(() => {
    if (activeClient) return activeClient;
    const d = typeof domain === "string" ? domain.trim().toLowerCase() : "";
    return d && isValidDomain(d) ? makeEphemeralClient(inferBaseUrl(d)) : null;
  }, [activeClient, domain]);
  const signedIn = !!activeClient;
  const { resolved } = useTypography();
  const ink = useInk();

  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!slug || hydrating) return;
    if (!client) {
      // Signed out with no server to ask -- say so instead of spinning.
      setLoading(false);
      setError(t("pages.loadFailed"));
      return;
    }
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const res = await client.feeds.getPage({
        pageId: decodeURIComponent(String(slug)),
        // Present for remote pages — server-hydrates from that origin.
        domain: domain ? String(domain) : undefined,
      });
      setPage(res?.item || res?.page || res || null);
    } catch (e) {
      setError(
        e?.name === "NetworkError"
          ? t("auth.serverUnreachable")
          : loadErrorMessage(e, t, { kind: "page", fallback: t("pages.loadFailed") })
      );
    } finally {
      setLoading(false);
    }
  }, [client, slug, domain, hydrating, t]);

  useEffect(() => {
    load();
  }, [load]);
  const reloadQuiet = useCallback(() => load({ quiet: true }), [load]);
  const { refreshing, onRefresh } = usePullRefresh(reloadQuiet);

  const author = page?.actor || null;
  const imageSrc = resolvePageImage(page?.image, client);
  const updatedAt = page?.updatedAt && page.updatedAt !== page.createdAt
    ? page.updatedAt
    : null;

  // Public URL for this page — used by both share paths.
  const baseUrl = client?.http?.baseUrl;
  const pageUrl =
    page?.url ||
    (baseUrl
      ? `${baseUrl.replace(/\/$/, "")}/pages/${encodeURIComponent(
          page?.slug || String(slug)
        )}`
      : null);

  function shareAsLink() {
    setShareOpen(false);
    if (!pageUrl) return;
    router.push(`/compose?type=Link&href=${encodeURIComponent(pageUrl)}`);
  }

  async function shareToApps() {
    setShareOpen(false);
    if (!pageUrl) return;
    try {
      await Share.share({
        message: pageUrl,
        url: pageUrl,
        title: page?.title || page?.name,
      });
    } catch {
      // user dismissed or share unavailable — no-op
    }
  }

  const insets = useSafeAreaInsets();

  const typography = {
    fonts: {
      regular: resolved.regularFamily,
      bold: resolved.boldFamily,
      italic: resolved.italicFamily,
    },
    fontSize: resolved.fontSize,
    lineHeight: resolved.lineHeight,
  };

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader
        back
        title={page?.title || page?.name}
        right={
          page ? (
            <Pressable
              onPress={() => setShareOpen(true)}
              hitSlop={8}
              android_ripple={{ color: "rgba(255,255,255,0.18)", borderless: true }}
              className="w-9 h-9 items-center justify-center"
              accessibilityRole="button"
              accessibilityLabel={t("pages.a11y.share")}
            >
              <Share2 size={18} color="#FFFFFF" strokeWidth={1.9} />
            </Pressable>
          ) : null
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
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
            <Button
              label={t("common.back")}
              variant="ghost"
              onPress={() =>
                router.canGoBack() ? router.back() : router.replace(signedIn ? "/feed" : "/welcome")
              }
            />
          </View>
        ) : page ? (
          <>
            {/* Header */}
            <View className="px-5 pt-5">
              <Eyebrow>{t("pages.page")}</Eyebrow>
              <Text
                className="font-ui text-3xl text-base-content leading-tight mt-2 mb-3"
                accessibilityRole="header"
                style={dirStyle(page.title || page.name)}
              >
                {page.title || page.name}
              </Text>

              {imageSrc ? (
                <Image
                  source={{ uri: imageSrc }}
                  accessible={false}
                  className="w-full h-64 mb-4   bg-base-200"
                  resizeMode="cover"
                />
              ) : null}

              {page.summary ? (
                <Text className="font-ui italic text-lg text-base-content/75 leading-snug mb-4" style={dirStyle(page.summary)}>
                  {page.summary}
                </Text>
              ) : null}

              {/* Author + updated/created */}
              {author ? (
                <View className="flex-row items-center mb-3   pb-4">
                  <Avatar
                    actor={author}
                    size={36}
                    baseUrl={client?.http?.baseUrl}
                  />
                  <View className="ms-3 flex-1">
                    <Text
                      className="font-ui text-sm font-bold text-base-content"
                      numberOfLines={1}
                      style={dirStyle(author.name || author.id)}
                    >
                      {author.name || author.id}
                    </Text>
                    <Text
                      className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55"
                      numberOfLines={1}
                    >
                      {updatedAt
                        ? t("pages.updatedAgo", { time: timeAgo(updatedAt) })
                        : timeAgo(page.createdAt || page.publishedAt)}
                    </Text>
                  </View>
                </View>
              ) : null}

              {page.tags?.length > 0 ? (
                <View className="flex-row items-center flex-wrap mb-3">
                  <Tag
                    size={11}
                    color={ink(0.45)}
                    strokeWidth={1.75}
                  />
                  {page.tags.map((tag) => (
                    <Text
                      key={tag}
                      className="font-ui text-[11px] uppercase tracking-[0.16em] text-base-content/55 ms-2"
                    >
                      {tag}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Body — typography-aware padding for column width */}
            <View
              style={{ paddingHorizontal: resolved.paddingHorizontal, paddingTop: 8 }}
            >
              {page.body ? (
                <HtmlContent
                  html={page.body}
                  fonts={typography.fonts}
                  fontSize={typography.fontSize}
                  lineHeight={typography.lineHeight}
                  selectable
                />
              ) : (
                <Text className="font-ui text-base text-base-content/50">
                  {t("post.noContent")}
                </Text>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>

      {/* Share sheet — as a Kowloon Link post, or via the OS share sheet. */}
      <Modal
        visible={shareOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setShareOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          className="flex-1 bg-black/50 justify-end"
          onPress={() => setShareOpen(false)}
          accessible={false}
        >
          <Pressable onPress={() => {}} accessible={false}>
            <SafeAreaView edges={["bottom"]} className="bg-base-100">
              <View className="flex-row items-center justify-between px-5 pt-4 pb-2">
                <Text
                  className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50"
                  accessibilityRole="header"
                >
                  {t("pages.shareHeading")}
                </Text>
                <Pressable
                  onPress={() => setShareOpen(false)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.close")}
                >
                  <X size={18} color={ink(0.6)} strokeWidth={2} />
                </Pressable>
              </View>
              {signedIn ? (
              <Pressable
                onPress={shareAsLink}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                accessibilityRole="button"
                className="flex-row items-center px-5 py-4"
              >
                <Link2 size={18} color={ink(0.85)} strokeWidth={1.75} />
                <Text className="font-ui text-base text-base-content ms-3">
                  {t("pages.shareAsPost")}
                </Text>
              </Pressable>
              ) : null}
              <Pressable
                onPress={shareToApps}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                accessibilityRole="button"
                className="flex-row items-center px-5 py-4"
              >
                <Share2 size={18} color={ink(0.85)} strokeWidth={1.75} />
                <Text className="font-ui text-base text-base-content ms-3">
                  {t("pages.shareToApps")}
                </Text>
              </Pressable>
            </SafeAreaView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
