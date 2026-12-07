// Feed post card — editorial, type-aware. Renders a preview (title + plain
// text), never the full HTML body; tapping opens the post detail screen.
//
// Post types: Note, Article, Media, Link, Event. Each gets an accent color
// and type-appropriate treatment.

import { memo, useCallback, useMemo } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Play, Music } from "lucide-react-native";

import { resolveEmbed } from "@kowloon/client";
import { ImageRows, HeaderImage, toLayoutItem } from "./PostImages.jsx";
import { FEED_IMAGE_LIMITS } from "@kowloon/client";
import { Avatar } from "./Avatar.jsx";
import { EmbedPlayer } from "./EmbedPlayer.jsx";
import { LocationLine } from "./LocationLine.jsx";
import { PostActionBar } from "./PostActionBar.jsx";
import { ReactSummaryRow } from "./ReactSummaryRow.jsx";
import {
  useContentWarning,
  HiddenPostLine,
  WarningBar,
  WarningChip,
  SensitiveCover,
} from "./ContentWarning.jsx";
import { HtmlContent } from "../HtmlContent.jsx";
import { useImageViewer } from "../ImageViewerProvider.jsx";
import { useActiveClient } from "../../lib/useActiveClient.js";
import { useTypography } from "../../lib/TypographyContext.js";
import { useInk } from "../../lib/useInk.js";
import { openKowloonLink } from "../../lib/parseKowloonUrl.js";
import { timeAgo } from "../../lib/time.js";
import { dirStyle } from "../../lib/textDirection.js";
import { formatDuration } from "../../lib/formatDuration.js";
// Classify an attachment by mediaType, with a fallback for `.m4a` files
// which Android sometimes labels `video/mp4` even though they're audio.
// An attachment may arrive as a rich { url, mediaType, name } object (enriched
// feeds) or as a bare URL string (feeds that don't enrich — groups, My Posts —
// and enriched feeds hand back empty mediaType for stored proxy URLs).
const attUrl = (att) => (typeof att === "string" ? att : att?.url || att?.href || "");

// Full-viewer item: URL plus title (File.name) and alt (File.summary) so the
// fullscreen viewer can caption the image.
const attItem = (att) =>
  typeof att === "string"
    ? att
    : { uri: attUrl(att), title: att?.name || "", alt: att?.alt || att?.summary || "" };

function attachmentKind(att) {
  const mime = (att?.mediaType || att?.mimeType || att?.type || "").toLowerCase();
  const src = (attUrl(att) || att?.name || "").toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (/\.(m4a|aac|mp3|wav|ogg|flac)(\?|$)/.test(src)) return "audio";
  if (/\.(mp4|mov|webm|m4v)(\?|$)/.test(src)) return "video";
  // Unknown/empty mediaType: assume image. Media posts are photo-first, and
  // defaulting to an audio player was the #45 bug (images shown as "...audio").
  return "image";
}

// Static class strings — NativeWind needs the full class name at build time,
// so we can't interpolate `text-post-${type}`.
const TYPE_META = {
  Note: { label: "Note", accent: "text-post-note", bar: "bg-post-note" },
  Article: { label: "Article", accent: "text-post-article", bar: "bg-post-article" },
  Media: { label: "Media", accent: "text-post-media", bar: "bg-post-media" },
  Link: { label: "Link", accent: "text-post-link", bar: "bg-post-link" },
  Event: { label: "Event", accent: "text-post-event", bar: "bg-post-event" },
};

// Event calendar tear-off block — ported from web's EventCard.jsx (Card.md
// decision 3). Month strip in the post-event color, day number in display
// type, day-of-week below.
function formatStartTime(start) {
  if (!start) return null;
  return new Date(start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true });
}

function CalendarBlock({ date }) {
  const { i18n } = useTranslation();
  if (!date) return null;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  // Month and weekday names come from Intl in the app's language ("SEP",
  // "MON" in English), so they translate themselves.
  const lang = i18n.language;
  const month = d.toLocaleDateString(lang, { month: "short" }).toLocaleUpperCase(lang);
  const dow = d.toLocaleDateString(lang, { weekday: "short" }).toLocaleUpperCase(lang);
  const full = d.toLocaleDateString(lang, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  return (
    <View
      className="w-14 border-2 border-base-300 overflow-hidden"
      accessible
      accessibilityLabel={full}
    >
      <View className="items-center justify-center py-0.5 bg-post-event">
        <Text className="font-ui text-[10px] font-bold uppercase tracking-widest text-white">
          {month}
        </Text>
      </View>
      <View className="items-center justify-center py-1 bg-base-100">
        <Text className="font-display text-3xl leading-none text-base-content">{d.getDate()}</Text>
        <Text className="font-ui text-[9px] uppercase tracking-widest text-base-content/40 mt-0.5">
          {dow}
        </Text>
      </View>
    </View>
  );
}

function hostOf(url) {
  if (!url) return "";
  return String(url)
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");
}

// "Continue reading…" excerpt hint. The server emits `post.summary` only when it
// truncated the body (>2 paragraphs or a very long paragraph — see Post.js
// generateSummary), so its presence is the signal that the card is an excerpt.
// Shown for every truncatable type (Note/Article/Event and now Link/Media).
function ContinueReading({ show }) {
  const { t } = useTranslation();
  if (!show) return null;
  return (
    <Text className="font-ui italic text-base-content/45 mt-2 text-right">
      {t("post.continueReading")}
    </Text>
  );
}

// memo'd: feed lists re-render often (pagination, refresh, provider updates);
// with stable props (feed passes the stable removePost via onRemove instead of
// a per-render closure) unchanged cards skip re-rendering.
export const PostCard = memo(function PostCard({ post, onDeleted, onRemove }) {
  const { t } = useTranslation();
  const router = useRouter();
  const viewer = useImageViewer();
  const client = useActiveClient();
  const currentUser = client?.auth?.getUser?.() || null;
  const meta = TYPE_META[post?.type] || TYPE_META.Note;
  const { resolved } = useTypography();
  // Font family + sizes from the user's reading preference, applied to the
  // post's content: body, title, and the author name/handle — so a post reads
  // cohesively in the chosen face. (Type label + timestamp stay UI chrome.)
  // Memoized so HtmlContent's own useMemo (keyed on fonts) isn't defeated by
  // a fresh object every render.
  const contentFonts = useMemo(
    () => ({
      regular: resolved.regularFamily,
      bold: resolved.boldFamily,
      italic: resolved.italicFamily,
    }),
    [resolved.regularFamily, resolved.boldFamily, resolved.italicFamily]
  );
  // onRemove(postId) lets lists pass one stable callback for every card.
  const postId = post?.id;
  const handleDeleted = useCallback(() => {
    onDeleted?.();
    onRemove?.(postId);
  }, [onDeleted, onRemove, postId]);
  const titleStyle = {
    fontFamily: resolved.boldFamily,
    fontSize: Math.round(resolved.fontSize * 1.4),
    lineHeight: Math.round(resolved.fontSize * 1.6),
  };
  const ink = useInk();
  // Content warning: hidden (one line) / warned (bar instead of the body) /
  // open; sensitive media stays covered until tapped.
  const cw = useContentWarning(post);

  const actor = post?.actor || {};
  const handle = actor.id || post?.actorId || "";
  const name = actor.name || handle.replace(/^@/, "");
  const eventStart = post?.event?.startDate || post?.startTime;
  const eventSubheader = [formatStartTime(eventStart), post?.location?.name].filter(Boolean).join(" | ");

  const title = post?.title?.trim();
  // Articles carry a generated `summary`; Notes don't — their `body` is the
  // whole (short) post, so fall back to it.
  const previewHtml = (post?.summary || post?.body || "").trim();
  const plainPreview = post?.textPreview?.trim();
  const image = post?.featuredImage || post?.image || null;
  // For Link posts the host shown is the *external* URL's host (post.href),
  // not the Kowloon canonical post URL (post.url) — those are always our own
  // domain.
  const linkHost = post?.type === "Link" ? hostOf(post?.href) : "";
  // Rich-media embed (YouTube, …) derived from the link URL via the shared
  // recognizer — inline-capable providers get a player in the image slot.
  const embed = post?.type === "Link" && post?.href ? resolveEmbed(post.href) : null;

  function open() {
    router.push(`/post/${encodeURIComponent(post.id)}`);
  }

  function openExternal() {
    // A Kowloon link (post, group, circle, user, page) opens in-app; anything
    // else goes to the browser.
    if (post?.href) openKowloonLink(post.href);
  }

  if (cw.stage === "hidden") {
    return <HiddenPostLine label={cw.decision.hiddenLabel} onShow={cw.reveal} />;
  }

  return (
    <Pressable
      onPress={open}
      android_ripple={{ color: "rgba(0,0,0,0.04)" }}
      className="  bg-base-100"
      // Not one big accessible element: screen readers would then skip every
      // control inside the card. The type/time corner below opens the post.
      accessible={false}
    >
      <View className="px-5 py-5">
        {/* Author row — left side (avatar + name/handle) navigates to the
            user's profile; the type/time on the right stays inside the parent
            Pressable so a tap there still opens the post. */}
        <View className="flex-row items-center mb-3">
          <Pressable
            onPress={() => {
              if (handle) router.push(`/user/${encodeURIComponent(handle)}`);
            }}
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            className="flex-row items-center flex-1 min-w-0"
            accessibilityRole="link"
            accessibilityLabel={t("post.a11y.openProfile", { name: name || handle })}
          >
            <Avatar actor={actor} size={38} />
            <View className="flex-1 ms-3">
              {/* Byline is chrome, not reader content -- fixed font-ui
                  regardless of the reader's typography preference
                  (Card.md decision 1), matching web's PostMeta. */}
              <Text className="font-ui font-medium text-base text-base-content" numberOfLines={1} style={dirStyle(name)}>
                {name}
              </Text>
              <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
                {handle}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={open}
            className="items-end ms-2"
            accessibilityRole="link"
            accessibilityLabel={t("post.a11y.openPostTyped", {
              type: t(`postTypes.${post?.type || "Note"}`, { defaultValue: meta.label }),
              time: timeAgo(post?.publishedAt || post?.createdAt, "long"),
            })}
          >
            <Text
              className={`font-ui text-[10px] uppercase tracking-[0.16em] ${meta.accent}`}
            >
              {t(`postTypes.${post?.type || "Note"}`, { defaultValue: meta.label })}
            </Text>
            <Text className="font-ui text-xs text-base-content/50 mt-0.5">
              {timeAgo(post?.publishedAt || post?.createdAt)}
            </Text>
          </Pressable>
        </View>

        {cw.stage === "warned" ? (
          <WarningBar decision={cw.decision} onShow={cw.reveal} />
        ) : (
        <>
        <WarningChip decision={cw.decision} />
        {post?.type === "Media" ? (
          /* Media: optional title, then caption, then each attachment as a
             tile. Images render in a 2-col grid; videos and audio render as
             full-width rows below. Falls back to the legacy single `image`
             field for older posts that pre-date attachments. */
          <>
            {title ? (
              <Text className="text-base-content mb-1.5" style={[titleStyle, dirStyle(title)]}>
                {title}
              </Text>
            ) : null}
            <LocationLine location={post?.location} />
            {/* Media above the body -- always, like the web card. Capped at 4
                attachments; a 5th+ turns the last one into a "+N more" link
                to the full post. Images keep their own shapes in rows,
                cropped around their focus point (PostImages.jsx). Video and
                audio show as tiles here -- full playback lives on the
                detail screen (Card.md decision 2). */}
            {Array.isArray(post.attachments) && post.attachments.length > 0 ? (
              <SensitiveCover hidden={cw.mediaHidden} onReveal={cw.revealMedia} className="mb-3">
              <View className={cw.mediaHidden ? "" : "mb-3"}>
                {(() => {
                  const shown = post.attachments.slice(0, 4);
                  const extra = post.attachments.length - shown.length;
                  const imageAtts = post.attachments.filter((a) => attachmentKind(a) === "image");
                  const imageItems = imageAtts.map(attItem);
                  return (
                    <ImageRows
                      items={shown.map((att) => toLayoutItem(att, attachmentKind(att)))}
                      onPressItem={(i) => {
                        const att = shown[i];
                        if (attachmentKind(att) !== "image" || (extra > 0 && i === shown.length - 1)) {
                          open();
                          return;
                        }
                        viewer?.open(imageItems, imageAtts.findIndex((a) => attUrl(a) === attUrl(att)));
                      }}
                      renderPlaceholder={(it) => (
                        <View className="items-center">
                          {it.kind === "video" ? <Play size={28} color={ink(0.55)} /> : <Music size={28} color={ink(0.55)} />}
                          {formatDuration(it.duration) ? (
                            <Text className="font-ui text-xs text-base-content/60 mt-1" style={{ fontVariant: ["tabular-nums"] }}>
                              {formatDuration(it.duration)}
                            </Text>
                          ) : null}
                        </View>
                      )}
                      renderOverlay={(i) =>
                        extra > 0 && i === shown.length - 1 ? (
                          <View className="absolute inset-0 bg-black/60 items-center justify-center">
                            <Text className="font-ui text-sm uppercase tracking-widest text-white">{t("post.moreMedia", { count: extra })}</Text>
                          </View>
                        ) : null
                      }
                    />
                  );
                })()}
              </View>
              </SensitiveCover>
            ) : image ? (
              <SensitiveCover hidden={cw.mediaHidden} onReveal={cw.revealMedia} className="mb-3">
                <HeaderImage
                  uri={image}
                  info={post?.featuredImageInfo}
                  limits={FEED_IMAGE_LIMITS}
                  className={cw.mediaHidden ? "" : "mb-3"}
                  onPress={() => viewer?.open([image], 0)}
                />
              </SensitiveCover>
            ) : null}
            {previewHtml ? (
              <View>
                <HtmlContent
                  html={previewHtml}
                  fonts={contentFonts}
                  fontSize={resolved.fontSize}
                  lineHeight={resolved.lineHeight}
                />
                <ContinueReading show={!!post?.summary} />
              </View>
            ) : null}
          </>
        ) : post?.type === "Link" ? (
          /* Image-first link card: image on top, then the link title, then
             the description. Image and title open the external URL; tapping
             elsewhere on the card still opens the post detail. */
          <>
            <SensitiveCover hidden={cw.mediaHidden && (embed?.mode === "inline" || !!image)} onReveal={cw.revealMedia} className="mb-3">
            {embed?.mode === "inline" ? (
              <EmbedPlayer embed={embed} poster={image} />
            ) : image ? (
              <Pressable
                onPress={openExternal}
                className="mb-3"
                accessibilityRole="link"
                accessibilityLabel={t("post.a11y.openLink", { title: title || linkHost })}
              >
                <HeaderImage uri={image} info={post?.featuredImageInfo} />
              </Pressable>
            ) : null}
            </SensitiveCover>
            {title ? (
              <Pressable onPress={openExternal} accessibilityRole="link">
                <Text className={`${meta.accent} mb-1`} style={[titleStyle, dirStyle(title)]}>
                  {title}
                </Text>
              </Pressable>
            ) : null}
            <LocationLine location={post?.location} />
            {/* Credit the ORIGINAL author when this Link is sharing another
                Kowloon post (#44) — tapping navigates to their profile, not
                the post (that's the outer card Pressable's job). Falls back
                to the bare (domain) for a plain external link, or an old
                share made before targetActor existed. */}
            {post?.targetActor ? (
              <Pressable
                onPress={() => router.push(`/user/${encodeURIComponent(post.targetActor.id)}`)}
                android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                accessibilityRole="link"
                accessibilityLabel={t("post.a11y.openProfile", {
                  name: post.targetActor.name ?? post.targetActor.id,
                })}
                className="flex-row items-center mb-1"
              >
                <Avatar actor={post.targetActor} size={20} />
                <Text className="font-ui text-sm text-base-content ms-2 shrink" numberOfLines={1} style={dirStyle(post.targetActor.name ?? post.targetActor.id)}>
                  {post.targetActor.name ?? post.targetActor.id}
                </Text>
                {/* No (domain) here — it's redundant, already inside the handle. */}
                <Text className="font-ui text-xs text-base-content/45 ms-1.5 shrink" numberOfLines={1}>
                  {post.targetActor.id}
                </Text>
              </Pressable>
            ) : linkHost ? (
              <Text className="font-ui text-xs text-base-content/45 mb-2">
                ({linkHost})
              </Text>
            ) : null}
            {previewHtml ? (
              <>
                <HtmlContent
                  html={previewHtml}
                  fonts={contentFonts}
                  fontSize={resolved.fontSize}
                  lineHeight={resolved.lineHeight}
                />
                <ContinueReading show={!!post?.summary} />
              </>
            ) : null}
          </>
        ) : post?.type === "Event" ? (
          /* Event: calendar tear-off block beside title + subheader
             (start time | location), ported from web's EventCard.jsx
             (Card.md decision 3) -- previously fell through the generic
             branch below with only a `prominent` flag on the location. */
          <>
            <View className="flex-row mb-2" style={{ gap: 12 }}>
              <CalendarBlock date={eventStart} />
              <View className="flex-1 min-w-0">
                {title ? (
                  <Text className="text-base-content" style={[titleStyle, dirStyle(title)]} numberOfLines={2}>
                    {title}
                  </Text>
                ) : null}
                {eventSubheader ? (
                  <Text className="font-ui text-sm font-bold text-base-content mt-1">{eventSubheader}</Text>
                ) : null}
              </View>
            </View>

            {image ? (
              <SensitiveCover hidden={cw.mediaHidden} onReveal={cw.revealMedia} className="mb-3">
              <Pressable
                onPress={() => viewer?.open([image], 0)}
                className="mb-3"
                accessibilityRole="imagebutton"
                accessibilityLabel={t("post.a11y.viewImage")}
              >
                <HeaderImage uri={image} info={post?.featuredImageInfo} />
              </Pressable>
              </SensitiveCover>
            ) : null}

            {previewHtml ? (
              <HtmlContent
                html={previewHtml}
                fonts={contentFonts}
                fontSize={resolved.fontSize}
                lineHeight={resolved.lineHeight}
              />
            ) : plainPreview ? (
              <Text
                className="text-base-content/80"
                style={{ fontFamily: resolved.regularFamily, fontSize: resolved.fontSize, lineHeight: resolved.lineHeight }}
                numberOfLines={title ? 3 : 5}
              >
                {plainPreview}
              </Text>
            ) : null}

            <ContinueReading show={!!post?.summary} />
          </>
        ) : (
          /* Default body — title + HTML preview + optional hero image. Used
             for Note and Article. */
          <>
            {title ? (
              <Text className="text-base-content mb-1.5" style={[titleStyle, dirStyle(title)]}>
                {title}
              </Text>
            ) : null}

            {/* Notes have no title, so the LocationLine here sits directly
                between the author row and the body. Articles get a tiny
                line under the title. */}
            <LocationLine location={post?.location} />

            {/* Featured/hero image above the body — always, like the web. */}
            {image ? (
              <SensitiveCover hidden={cw.mediaHidden} onReveal={cw.revealMedia} className="mb-3 mt-1">
              <Pressable
                onPress={() => viewer?.open([image], 0)}
                className="mb-3 mt-1"
                accessibilityRole="imagebutton"
                accessibilityLabel={t("post.a11y.viewImage")}
              >
                <HeaderImage uri={image} info={post?.featuredImageInfo} />
              </Pressable>
              </SensitiveCover>
            ) : null}

            {linkHost ? (
              <Text className={`font-ui text-xs mb-1.5 ${meta.accent}`}>
                {linkHost}
              </Text>
            ) : null}

            {previewHtml ? (
              <HtmlContent
                html={previewHtml}
                fonts={contentFonts}
                fontSize={resolved.fontSize}
                lineHeight={resolved.lineHeight}
              />
            ) : plainPreview ? (
              <Text
                className="text-base-content/80"
                style={{ fontFamily: resolved.regularFamily, fontSize: resolved.fontSize, lineHeight: resolved.lineHeight }}
                numberOfLines={title ? 3 : 5}
              >
                {plainPreview}
              </Text>
            ) : null}

            <ContinueReading show={!!post?.summary} />
          </>
        )}
        </>
        )}

        {/* Reaction summary — read-only emoji row + total, between body and bar (#79) */}
        <ReactSummaryRow post={post} />

        {/* Action bar — reply / react / repost / share / bookmark / more */}
        <View className="mt-1">
          <PostActionBar
            post={post}
            client={client}
            currentUser={currentUser}
            onDeleted={handleDeleted}
            size="sm"
          />
        </View>
      </View>
    </Pressable>
  );
});
