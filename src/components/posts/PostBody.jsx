// PostBody — the reading surface for a single post.
//
// Renders the full HTML body (no truncation, no "continue reading"), with
// type-specific chrome:
//   Note     — body only (location displayed by the caller above the body)
//   Article  — featured image + body
//   Media    — caption + attachment gallery (image grid, audio rows, video rows)
//   Link     — external title link + host + image + description body
//   Event    — start/end date+time + body (location displayed by the caller)
//
// Reading typography (font family, size, line-height) is passed in via `fonts`/
// `fontSize`/`lineHeight` so the detail screen can apply the user's prefs.

import { Linking, Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { t as translate } from "../../lib/i18n.js";

import { openKowloonLink } from "../../lib/parseKowloonUrl.js";
import { Avatar } from "./Avatar.jsx";
import { AudioAttachment } from "./AudioAttachment.jsx";
import { VideoAttachment } from "./VideoAttachment.jsx";
import { SensitiveCover } from "./ContentWarning.jsx";
import { LocationLine } from "./LocationLine.jsx";
import { HtmlContent } from "../HtmlContent.jsx";
import { useImageViewer } from "../ImageViewerProvider.jsx";
import { ImageRows, HeaderImage, toLayoutItem } from "./PostImages.jsx";
import { dirStyle } from "../../lib/textDirection.js";
// An attachment may arrive as a rich { url, mediaType, name } object (enriched
// feeds) or as a bare URL string (feeds that don't enrich, or empty mediaType
// for stored proxy URLs).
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
  // Unknown/empty mediaType: assume image (Media posts are photo-first). #45.
  return "image";
}

function hostOf(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return String(url)
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "");
  }
}

function formatEventRange(post) {
  const start = post?.event?.startDate || post?.startTime;
  const end = post?.event?.endDate || post?.endTime;
  if (!start) return null;

  const startD = new Date(start);
  if (Number.isNaN(startD.getTime())) return null;
  const endD = end ? new Date(end) : null;

  const dateFmt = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const timeFmt = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });

  const sDate = dateFmt.format(startD);
  const sTime = timeFmt.format(startD);

  if (!endD || Number.isNaN(endD.getTime())) {
    return { primary: sDate, secondary: sTime };
  }

  // Same calendar day → "Friday, May 30 · 7:00 PM – 10:00 PM"
  const sameDay =
    startD.getFullYear() === endD.getFullYear() &&
    startD.getMonth() === endD.getMonth() &&
    startD.getDate() === endD.getDate();
  if (sameDay) {
    return {
      primary: sDate,
      secondary: `${sTime} – ${timeFmt.format(endD)}`,
    };
  }
  return {
    primary: `${sDate}, ${sTime}`,
    secondary: translate("post.eventUntil", { date: dateFmt.format(endD), time: timeFmt.format(endD) }),
  };
}

// All of a post's images, in rows that keep each image's shape (same rules
// as the feed card, without its 4-image cap). Tapping one opens it
// fullscreen, swipeable across all the post's images.
function ImageGrid({ images }) {
  const viewer = useImageViewer();
  if (images.length === 0) return null;
  const items = images.map(attItem);
  return (
    <View className="mb-3">
      <ImageRows
        items={images.map((img) => toLayoutItem(img, "image"))}
        onPressItem={(i) => viewer?.open(items, i)}
      />
    </View>
  );
}

// Exported for Reply.jsx: a reply's photos/video/audio render the same way.
export function MediaAttachments({ attachments }) {
  if (!Array.isArray(attachments) || attachments.length === 0) return null;
  const images = attachments.filter((a) => attachmentKind(a) === "image");
  const others = attachments.filter((a) => attachmentKind(a) !== "image");
  return (
    <View>
      <ImageGrid images={images} />
      {others.map((att, i) => {
        const kind = attachmentKind(att);
        const key = `${att.url}-${i}`;
        if (kind === "video") return <VideoAttachment key={key} att={att} />;
        return <AudioAttachment key={key} att={att} />;
      })}
    </View>
  );
}

// mediaHidden / onRevealMedia: photos and video marked sensitive stay
// covered until tapped (see ContentWarning.jsx).
export function PostBody({ post, typography, mediaHidden = false, onRevealMedia }) {
  const { t } = useTranslation();
  const viewer = useImageViewer();
  const title = post?.title || post?.name;
  const html = post?.body || "";
  const fonts = typography?.fonts;
  const fontSize = typography?.fontSize ?? 17;
  const lineHeight = typography?.lineHeight;

  const type = post?.type;
  const eventRange = type === "Event" ? formatEventRange(post) : null;
  const hero =
    type === "Media"
      ? null
      : post?.featuredImage || (type === "Link" ? post?.image : null);

  function openHref() {
    // A Link post that points at any Kowloon object opens in-app, not the browser.
    if (post?.href) openKowloonLink(post.href);
  }

  const hasLocation = !!post?.location?.name;
  const locationProminent = type === "Event";

  return (
    <View>
      {/* Title — Link gets its own treatment (external link, with host below) */}
      {type === "Link" ? (
        <>
          {title ? (
            <Pressable onPress={openHref} accessibilityRole="link">
              <Text className="font-ui text-3xl text-post-link leading-tight mb-2" style={dirStyle(title)}>
                {title}
              </Text>
            </Pressable>
          ) : null}
          {/* Credit the ORIGINAL author when this Link is sharing another
              Kowloon post (#44) — tapping navigates to their profile.
              Falls back to the bare (domain), tapping opens the href, for a
              plain external link or an old share made before targetActor
              existed. */}
          {post?.targetActor ? (
            <Pressable
              onPress={() => router.push(`/user/${encodeURIComponent(post.targetActor.id)}`)}
              className="flex-row items-center mb-2"
              accessibilityRole="link"
              accessibilityLabel={t("post.a11y.openProfile", {
                name: post.targetActor.name ?? post.targetActor.id,
              })}
            >
              <Avatar actor={post.targetActor} size={22} />
              <Text className="font-ui text-sm text-base-content ms-2 shrink" numberOfLines={1} style={dirStyle(post.targetActor.name ?? post.targetActor.id)}>
                {post.targetActor.name ?? post.targetActor.id}
              </Text>
              {/* No (domain) here — it's redundant, already inside the handle. */}
              <Text className="font-ui text-xs text-base-content/55 ms-1.5 shrink" numberOfLines={1}>
                {post.targetActor.id}
              </Text>
            </Pressable>
          ) : post?.href ? (
            <Pressable onPress={openHref} accessibilityRole="link">
              <Text className="font-ui uppercase tracking-[0.18em] text-xs text-base-content/55 mb-2">
                ({hostOf(post.href)})
              </Text>
            </Pressable>
          ) : null}
        </>
      ) : title ? (
        <Text className="font-ui text-3xl text-base-content leading-tight mb-3" style={dirStyle(title)}>
          {title}
        </Text>
      ) : null}

      {/* Location — below the title (Article/Media/Link), prominent for Events,
          and between author row + body for Notes (which have no title). */}
      {hasLocation ? (
        <LocationLine
          location={post.location}
          prominent={locationProminent}
          className={locationProminent ? "mb-4" : "mb-3"}
        />
      ) : null}

      {/* Event details — date/time block. */}
      {type === "Event" && eventRange ? (
        <View className="  ps-4 mb-5">
          <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/55 mb-1">
            {t("post.when")}
          </Text>
          <Text className="font-ui text-lg font-bold text-base-content leading-snug">
            {eventRange.primary}
          </Text>
          {eventRange.secondary ? (
            <Text className="font-ui text-base text-base-content/75 leading-snug mt-0.5">
              {eventRange.secondary}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Hero image — Article, Event, or Link. Media uses the attachment
          gallery as its content. On Link posts the image is part of the
          clickable external surface (matching the title + host). */}
      {hero ? (
        <SensitiveCover hidden={mediaHidden} onReveal={onRevealMedia} className="mb-5">
        {type === "Link" && post?.href ? (
          <HeaderImage
            uri={hero}
            info={post?.featuredImageInfo}
            className="mb-5"
            onPress={openHref}
            accessibilityLabel={t("post.a11y.openLink", { title: title || hostOf(post.href) })}
          />
        ) : (
          <HeaderImage
            uri={hero}
            info={post?.featuredImageInfo}
            className="mb-5"
            onPress={() => viewer?.open([hero], 0)}
          />
        )}
        </SensitiveCover>
      ) : null}

      {/* Media gallery */}
      {type === "Media" ? (
        <SensitiveCover hidden={mediaHidden} onReveal={onRevealMedia} className="mb-3">
          <View className="mb-3">
            <MediaAttachments attachments={post?.attachments} />
          </View>
        </SensitiveCover>
      ) : null}

      {/* Body */}
      {html ? (
        <HtmlContent
          html={html}
          fonts={fonts}
          fontSize={fontSize}
          lineHeight={lineHeight}
          selectable
        />
      ) : !title ? (
        <Text className="font-ui text-base text-base-content/50">
          {t("post.noContent")}
        </Text>
      ) : null}

      {/* Non-Media attachments (Articles/Events occasionally ship with a
          downloadable file). Audio/video render inline; images get the
          grid treatment. */}
      {type !== "Media" && Array.isArray(post?.attachments) && post.attachments.length > 0 ? (
        <SensitiveCover hidden={mediaHidden} onReveal={onRevealMedia} className="mt-4">
          <View className="mt-4">
            <MediaAttachments attachments={post.attachments} />
          </View>
        </SensitiveCover>
      ) : null}
    </View>
  );
}
