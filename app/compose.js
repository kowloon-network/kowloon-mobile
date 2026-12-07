// Compose a post.
//
// Layout: post-type picker across the top, then the editor — a bordered box
// with the 10tap formatting toolbar on top of it (like the web composer) and
// the editing area filling the rest — then the audience selector + Cancel/
// Post below. A top toolbar is always visible, so formatting never depends on
// keyboard position. The bottom controls clear the keyboard via an explicit
// measured inset.
//
//
// On submit: pull the editor's ProseMirror JSON, convert to Markdown (the
// server stores Markdown source), createPost() via @kowloon/client.

import { useEffect, useRef, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { ThemedModal as Modal } from "../src/components/ui/ThemedModal.jsx";
import * as FileSystem from "expo-file-system/legacy";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  CoreBridge,
  RichText,
  TenTapStartKit,
  useBridgeState,
  useEditorBridge,
} from "@10play/tentap-editor";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Link2,
  Link2Off,
  Undo2,
  Redo2,
  X,
  Check,
  Image as ImageIcon,
  MapPin,
  Images,
  Music,
} from "lucide-react-native";

import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";

import { PostTypeDropdown } from "../src/components/posts/PostTypeDropdown.jsx";
import { PostTypeIcon } from "../src/components/posts/PostTypeIcon.jsx";
import { AudienceSelector } from "../src/components/posts/AudienceSelector.jsx";
import { ReplyReactScope } from "../src/components/posts/ReplyReactScope.jsx";
import { LocationField } from "../src/components/posts/LocationField.jsx";
import { ContentWarningButton, ContentWarningSheet } from "../src/components/posts/ContentWarning.jsx";
import { DateTimeField } from "../src/components/posts/DateTimeField.jsx";
import { FocusPicker } from "../src/components/posts/FocusPicker.jsx";
import { HeaderImage } from "../src/components/posts/PostImages.jsx";
import { useActiveClient } from "../src/lib/useActiveClient.js";
import { requestFeedRefresh } from "../src/lib/feedRefreshSignal.js";
import { consumePendingShare } from "../src/lib/pendingShare.js";
import { useKeyboardInset } from "../src/lib/useKeyboardInset.js";
import { parseKowloonUrl } from "../src/lib/parseKowloonUrl.js";
import { pmToMarkdown } from "../src/lib/pmToMarkdown.js";
import { uploadFile } from "../src/lib/uploadFile.js";
import { COMPOSABLE_TYPES, POST_TYPES } from "../src/lib/postTypes.js";
import { useInk, useSolidInk } from "../src/lib/useInk.js";
import { useTranslation } from "react-i18next";
import { t as tr } from "../src/lib/i18n.js";
import { dirStyle } from "../src/lib/textDirection.js";
import { formatDuration } from "../src/lib/formatDuration.js";
// Bytes for a picked asset — ImagePicker gives fileSize, DocumentPicker gives
// size; fall back to a filesystem stat when neither is present.
async function assetSizeBytes(a) {
  const claimed = a?.fileSize ?? a?.size;
  if (typeof claimed === "number" && claimed > 0) return claimed;
  try {
    const info = await FileSystem.getInfoAsync(a?.uri, { size: true });
    return info?.size || 0;
  } catch {
    return 0;
  }
}

// A custom toolbar, not tentap's own <Toolbar> -- replicates web's exact
// button set, order, icons (lucide, same library as web's lucide-react),
// and flex-wrap layout. tentap's <Toolbar> hardcodes <Image source={png}>
// rendering per item (see ToolbarItemComp in its source) with no way to
// swap in a different icon component, so matching web's icons at all meant
// bypassing it and calling the editor bridge's own action methods
// directly -- the same ones tentap's own default items call internally
// (editor.toggleBold(), editorState.isBoldActive, etc., confirmed by
// reading node_modules/@10play/tentap-editor's actions.js).
//
// ICON_SIZE matches web's RichTextEditor.jsx ICON_SIZE exactly (15) --
// unlike tentap's raster PNG icons, lucide-react-native renders real SVG
// (react-native-svg) the same way lucide-react does on web, so a literal
// same-number size match is meaningful here in a way it wasn't for the
// PNG toolbar this replaced.
const ICON_SIZE = 15;
// Order matches web's RichTextEditor.jsx exactly: undo, redo, bold, italic,
// underline, strike, h1-h3, bulletList, orderedList, blockquote, code --
// link (handled separately below, opens a URL prompt plus a conditional
// unlink button, not a plain toggle like the rest) comes last on both.
// labelKey: the phrasebook key read out by screen readers for each button.
const TOOLBAR_ACTIONS = [
  {
    key: "undo", Icon: Undo2, labelKey: "editor.undo",
    onPress: (editor) => editor.undo(),
    isActive: () => false, isDisabled: (s) => !s.canUndo,
  },
  {
    key: "redo", Icon: Redo2, labelKey: "editor.redo",
    onPress: (editor) => editor.redo(),
    isActive: () => false, isDisabled: (s) => !s.canRedo,
  },
  {
    key: "bold", Icon: Bold, labelKey: "editor.bold",
    onPress: (editor) => editor.toggleBold(),
    isActive: (s) => s.isBoldActive, isDisabled: (s) => !s.canToggleBold,
  },
  {
    key: "italic", Icon: Italic, labelKey: "editor.italic",
    onPress: (editor) => editor.toggleItalic(),
    isActive: (s) => s.isItalicActive, isDisabled: (s) => !s.canToggleItalic,
  },
  {
    key: "underline", Icon: UnderlineIcon, labelKey: "editor.underline",
    onPress: (editor) => editor.toggleUnderline(),
    isActive: (s) => s.isUnderlineActive, isDisabled: (s) => !s.canToggleUnderline,
  },
  {
    key: "strike", Icon: Strikethrough, labelKey: "editor.strike",
    onPress: (editor) => editor.toggleStrike(),
    isActive: (s) => s.isStrikeActive, isDisabled: (s) => !s.canToggleStrike,
  },
  {
    key: "h1", Icon: Heading1, labelKey: "editor.heading1",
    onPress: (editor) => editor.toggleHeading(1),
    isActive: (s) => s.headingLevel === 1, isDisabled: (s) => !s.canToggleHeading,
  },
  {
    key: "h2", Icon: Heading2, labelKey: "editor.heading2",
    onPress: (editor) => editor.toggleHeading(2),
    isActive: (s) => s.headingLevel === 2, isDisabled: (s) => !s.canToggleHeading,
  },
  {
    key: "h3", Icon: Heading3, labelKey: "editor.heading3",
    onPress: (editor) => editor.toggleHeading(3),
    isActive: (s) => s.headingLevel === 3, isDisabled: (s) => !s.canToggleHeading,
  },
  {
    key: "bulletList", Icon: List, labelKey: "editor.bulletList",
    onPress: (editor) => editor.toggleBulletList(),
    isActive: (s) => s.isBulletListActive, isDisabled: (s) => !s.canToggleBulletList,
  },
  {
    key: "orderedList", Icon: ListOrdered, labelKey: "editor.orderedList",
    onPress: (editor) => editor.toggleOrderedList(),
    isActive: (s) => s.isOrderedListActive, isDisabled: (s) => !s.canToggleOrderedList,
  },
  {
    key: "blockquote", Icon: Quote, labelKey: "editor.blockquote",
    onPress: (editor) => editor.toggleBlockquote(),
    isActive: (s) => s.isBlockquoteActive, isDisabled: (s) => !s.canToggleBlockquote,
  },
  {
    key: "code", Icon: Code, labelKey: "editor.code",
    onPress: (editor) => editor.toggleCode(),
    isActive: (s) => s.isCodeActive, isDisabled: (s) => !s.canToggleCode,
  },
];

// Event date/time helpers — see project_event_datetime_logic memory.
const pad = (n) => String(n).padStart(2, "0");
// Link URL as typed -> a usable absolute URL, or "" if it isn't one. A bare
// "example.com/page" gets https:// (people rarely type the scheme), and only
// http(s) counts. One check shared by the preview fetch and the Post button,
// so the preview and the validation can't disagree.
function normalizeHref(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/i.test(u.protocol)) return "";
    if (!u.hostname || !u.hostname.includes(".")) return "";
    return withScheme;
  } catch {
    return "";
  }
}

// "3.2 MB" for the composer's audio list; null when the picker gave no size.
function formatBytes(n) {
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
function addOneHourToTime(time) {
  if (!time) return "";
  const [h, m] = time.split(":").map(Number);
  return `${pad(((h ?? 0) + 1) % 24)}:${pad(m ?? 0)}`;
}
function nextRoundHour() {
  const now = new Date();
  const h = now.getMinutes() > 0 ? (now.getHours() + 1) % 24 : now.getHours();
  return `${pad(h)}:00`;
}
function joinDateTime(date, time) {
  if (!date) return undefined;
  // Build the instant from the device's LOCAL wall-clock, then serialize to a
  // full UTC ISO. A bare "2026-07-23T00:00" has no zone, so the server read it
  // as UTC and the display (local Intl) shifted it by the viewer's offset — a
  // 00:00 event showed as 7pm the previous day in Panama (#63). Encoding the
  // real instant round-trips back to the same displayed wall-clock.
  const [y, mo, d] = String(date).split("-").map(Number);
  const [h, mi] = String(time || "00:00").split(":").map(Number);
  if (!y || !mo || !d) return time ? `${date}T${time}` : date;
  const dt = new Date(y, mo - 1, d, h || 0, mi || 0, 0, 0);
  return isNaN(dt.getTime()) ? (time ? `${date}T${time}` : date) : dt.toISOString();
}
function kindFromMime(m) {
  const s = (m || "").toLowerCase();
  if (s.startsWith("video/")) return "video";
  if (s.startsWith("audio/")) return "audio";
  return "image";
}

// expo-image-picker throws "Attempting to launch an unregistered
// ActivityResultLauncher" when Android recreated the app's Activity (config
// change, GPS use, memory pressure, "Don't keep activities"). It's a framework
// bug; the only recovery is a full app restart. Turn the raw Java stack into a
// plain-language instruction (#72).
function pickerErrorMessage(e, fallback) {
  const m = String(e?.message || "");
  if (/ActivityResultLauncher|unregistered/i.test(m)) {
    return tr("composer.pickerReset");
  }
  return e?.message || fallback;
}

// Video-frame thumbnails need the expo-video-thumbnails native module. Guard the
// require + call so a dev client that wasn't built with it (or any failure) just
// falls back to a labeled tile instead of crashing.
let VideoThumbnails;
try {
  VideoThumbnails = require("expo-video-thumbnails");
} catch {
  VideoThumbnails = null;
}
async function makeVideoThumb(uri) {
  if (!VideoThumbnails?.getThumbnailAsync) return null;
  try {
    const { uri: thumb } = await VideoThumbnails.getThumbnailAsync(uri, { time: 0 });
    return thumb || null;
  } catch {
    return null;
  }
}

// On-device video transcode (#80) needs the react-native-compressor native
// module. Guard the require the same way as VideoThumbnails above, so a dev
// client that wasn't rebuilt with it just skips straight to the original file
// -- which then falls back to the existing oversize-reject Alert below.
let VideoCompressor;
try {
  VideoCompressor = require("react-native-compressor").Video;
} catch {
  VideoCompressor = null;
}

// Downscale to 1080p long edge at a bitrate that lands a typical clip
// comfortably under the server's upload ceiling (a 74s 4K clip at ~383MB
// compresses to roughly 30MB at these settings). Falls back to the original
// asset untouched on any failure -- keepUnderLimit's existing Alert is the
// safety net for anything still oversized afterward.
// Best-effort delete of a temp file we created (compressed video).
function deleteTempFile(uri) {
  if (!uri) return;
  FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

async function compressVideoAsset(asset, onProgress) {
  if (!VideoCompressor?.compress) return asset;
  try {
    const compressedUri = await VideoCompressor.compress(
      asset.uri,
      { compressionMethod: "manual", maxSize: 1080, bitrate: 3000000 },
      (progress) => onProgress?.(Math.round(progress * 100))
    );
    if (!compressedUri) return asset;
    return { ...asset, uri: compressedUri, fileSize: undefined, size: undefined };
  } catch (e) {
    console.warn("Video compression failed, uploading original:", e?.message);
    return asset;
  }
}

export default function Compose() {
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const solidInk = useSolidInk();
  const { t } = useTranslation();
  // Repost / share-as-Link prefill: the action bar's Repost button navigates
  // here with `?type=Link&href=...&title=...&featuredImage=...` so the user
  // can edit before posting.
  const params = useLocalSearchParams();

  // Inbound OS share of text/files (ShareIntentHandler routed us here with
  // ?fromShare=1). Consumed once. URL shares don't use this — they arrive as
  // ?type=Link&href=... on the normal param path.
  const shareRef = useRef(params.fromShare ? consumePendingShare() : null);
  const shared = shareRef.current;

  // The user's composing defaults. Used ONLY to fill a value that a render-time
  // param (repost / share intake) hasn't already dictated.
  const prefs = client?.auth?.getUser?.()?.prefs || {};

  const [type, setType] = useState(
    shared?.kind === "files"
      ? "Media"
      : shared?.kind === "text"
      ? "Note"
      : typeof params.type === "string" && COMPOSABLE_TYPES.includes(params.type)
      ? params.type
      : COMPOSABLE_TYPES.includes(prefs.defaultPostType)
      ? prefs.defaultPostType
      : "Note"
  );
  const [title, setTitle] = useState(
    typeof params.title === "string" ? params.title : ""
  );
  const [linkHref, setLinkHref] = useState(
    typeof params.href === "string" ? params.href : ""
  );
  const [linkPreview, setLinkPreview] = useState(null);
  // Repost prefill: when the action bar's Repost button hands off a Kowloon
  // post, this carries the source post's featuredImage URL. It wins over the
  // link-preview fetch's image at submit time so the reshare keeps the
  // original's hero, not whatever the server's OG fetch returns.
  const [forcedFeaturedImage] = useState(
    typeof params.featuredImage === "string" && params.featuredImage
      ? params.featuredImage
      : null
  );
  // Repost prefill: a plain-text excerpt of the source post — injected into
  // the editor as a Markdown-style blockquote once the editor reports ready.
  const repostQuoteRef = useRef(
    typeof params.quote === "string" ? params.quote : ""
  );
  const repostInjectedRef = useRef(false);
  // Shared plain text (Note) — seeded into the editor once it's ready.
  const sharedTextRef = useRef(shared?.kind === "text" ? shared.text || "" : "");
  const sharedTextInjectedRef = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  // When resharing a Community post, PostActionBar passes the original's audience
  // as `constrain` so this Link post can't be widened past it (#47).
  const constrainAudience =
    typeof params.constrain === "string" && params.constrain ? params.constrain : null;
  // A render-time audience (repost constraint or explicit ?to=) wins over the
  // pref default; only its absence falls back to prefs.defaultTo.
  const audienceFromParam =
    constrainAudience ||
    (typeof params.to === "string" && params.to ? params.to : null);
  const [audience, setAudience] = useState(
    audienceFromParam || prefs.defaultTo || "@public"
  );
  // Reply/react scope — track the post audience until narrowed by hand. When the
  // audience came from the user's pref (not a param), seed these from their
  // defaultcanReply/defaultcanReact prefs too; when it came from a repost/share
  // param, track that audience so we never end up broader than the post itself.
  const [canReply, setCanReply] = useState(
    audienceFromParam ? audience : prefs.defaultcanReply || audience
  );
  const [canReact, setCanReact] = useState(
    audienceFromParam ? audience : prefs.defaultcanReact || audience
  );
  const [posting, setPosting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({}); // att.uri → percent (#69)
  const [compressProgress, setCompressProgress] = useState({}); // att.pickId → percent (#80)
  const [error, setError] = useState(null);

  // Upload bookkeeping (#30):
  //  - uploadedIdsRef: `${audience}|${uri}` -> file id, so a retry after a
  //    partial failure reuses files that already uploaded instead of
  //    re-sending (and orphaning) them.
  //  - tempUrisRef: compressed-video temp files we created; deleted after
  //    they upload and on unmount so they don't pile up in the cache dir.
  //  - abortRef: aborts in-flight uploads when the composer unmounts.
  const uploadedIdsRef = useRef(new Map());
  const tempUrisRef = useRef(new Set());
  const abortRef = useRef(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    const temps = tempUrisRef.current;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      for (const uri of temps) deleteTempFile(uri);
      temps.clear();
    };
  }, []);

  // This server's upload ceiling, from its public `maxUploadSize` setting (MB).
  // Per-server; used to reject oversized picks up front instead of a doomed
  // multi-minute upload. Default until the server profile loads.
  const [maxUploadBytes, setMaxUploadBytes] = useState(100 * 1024 * 1024);
  useEffect(() => {
    let cancelled = false;
    client?.feeds
      ?.getServerInfo?.()
      .then((info) => {
        const mb = Number(info?.settings?.maxUploadSize);
        if (!cancelled && mb > 0) setMaxUploadBytes(mb * 1024 * 1024);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [client]);

  // Drop picks over the limit and tell the user clearly (Alert — never lost
  // off-screen). Returns the accepted assets.
  async function keepUnderLimit(assets) {
    const accepted = [];
    const rejected = [];
    for (const a of assets) {
      const size = await assetSizeBytes(a);
      if (size > maxUploadBytes) rejected.push({ a, size });
      else accepted.push(a);
    }
    if (rejected.length) {
      const mb = (b) => Math.max(1, Math.round(b / (1024 * 1024)));
      const limitMb = Math.round(maxUploadBytes / (1024 * 1024));
      Alert.alert(
        t("composer.tooLargeTitle", { count: rejected.length }),
        rejected
          .map((r) =>
            t("composer.fileSize", {
              name: r.a.fileName || r.a.name || t("composer.thisFile"),
              size: mb(r.size),
            })
          )
          .join("\n") +
          "\n\n" +
          t("composer.serverLimit", { limit: limitMb })
      );
    }
    return accepted;
  }

  // Article featuredImage — local URI from the picker, uploaded at submit.
  const [featuredImage, setFeaturedImage] = useState(null); // { uri, name, mimeType } | null

  // Media attachments — array of { uri, name, mimeType, kind }.
  // kind: 'image' | 'video' | 'audio'. Uploaded at submit; the returned
  // file IDs become the post's attachments[] array.
  const [attachments, setAttachments] = useState(
    shared?.kind === "files" && Array.isArray(shared.files)
      ? shared.files.map((f) => {
          const kind = kindFromMime(f.mimeType);
          return {
            uri: f.uri,
            name: f.name,
            title: "",
            alt: "",
            mimeType: f.mimeType,
            kind,
            thumbUri: kind === "image" ? f.uri : null,
          };
        })
      : []
  );

  // Universal geotag — available on every post type. null when unset;
  // otherwise { name, lat, lon }.
  const [location, setLocation] = useState(null);
  // Content warning + "blur photos" (sensitive). A reshare starts with the
  // original's warning (PostActionBar passes it as `cw` / `sensitive`).
  const [contentWarning, setContentWarning] = useState(() => {
    if (typeof params.cw !== "string" || !params.cw) return null;
    try {
      const v = JSON.parse(params.cw);
      return v && (v.categories?.length || v.note)
        ? { categories: v.categories || [], note: v.note || "" }
        : null;
    } catch {
      return null;
    }
  });
  const [sensitive, setSensitive] = useState(params.sensitive === "1");
  const [cwOpen, setCwOpen] = useState(false);
  const composeHasMedia =
    (type === "Media" && attachments.length > 0) ||
    ((type === "Article" || type === "Event") && !!featuredImage) ||
    (type === "Link" && !!(forcedFeaturedImage || linkPreview?.image));

  // Event date/time — four separate string parts per
  // project_event_datetime_logic memory. Auto-fill rules in
  // handleStartDateChange / handleStartTimeChange below.
  const [startDatePart, setStartDatePart] = useState("");
  const [startTimePart, setStartTimePart] = useState("");
  const [endDatePart, setEndDatePart] = useState("");
  const [endTimePart, setEndTimePart] = useState("");

  function handleStartDateChange(date) {
    setStartDatePart(date);
    // Default the end date to match the start.
    setEndDatePart(date);
    if (date && !startTimePart) {
      const rounded = nextRoundHour();
      setStartTimePart(rounded);
      setEndTimePart(addOneHourToTime(rounded));
    }
  }

  function handleStartTimeChange(time) {
    setStartTimePart(time);
    if (time) setEndTimePart(addOneHourToTime(time));
  }

  async function pickFeaturedImage() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setFeaturedImage({
        uri: asset.uri,
        name: asset.fileName || `image-${Date.now()}.jpg`,
        mimeType: asset.mimeType || "image/jpeg",
      });
    } catch (e) {
      setError(pickerErrorMessage(e, t("composer.couldNotOpenPhotos")));
    }
  }

  function buildAttachment(a, pickId) {
    const isVideo = a.type === "video";
    return {
      pickId,
      uri: a.uri,
      name:
        a.fileName ||
        `${isVideo ? "video" : "image"}-${Date.now()}.${
          isVideo ? "mp4" : "jpg"
        }`,
      title: "",
      alt: "",
      mimeType: a.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
      kind: isVideo ? "video" : "image",
      // Images use their own uri as the thumbnail; video thumbs are
      // generated below (native module) and patched in.
      thumbUri: isVideo ? null : a.uri,
    };
  }

  async function pickPhotosOrVideos() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        allowsMultipleSelection: true,
        // quality MUST be 1.0 (and allowsEditing false, the default) or Android
        // re-encodes the pick to a single JPEG frame — flattening animated GIFs.
        // The server resizes non-GIF images anyway, so full quality is fine here.
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;

      const picked = result.assets.map((a) => ({
        asset: a,
        pickId: `${Date.now()}_${Math.random().toString(36).slice(2)}`,
        isVideo: a.type === "video",
      }));
      const images = picked.filter((p) => !p.isVideo);
      const videos = picked.filter((p) => p.isVideo);

      // Images: unchanged -- size-check up front.
      if (images.length) {
        const accepted = await keepUnderLimit(images.map((p) => p.asset));
        const acceptedPicks = images.filter((p) => accepted.includes(p.asset));
        if (acceptedPicks.length) {
          setAttachments((prev) => [
            ...prev,
            ...acceptedPicks.map((p) => buildAttachment(p.asset, p.pickId)),
          ]);
        }
      }
      if (!videos.length) return;

      // Videos (#80): show the tile right away in a "compressing" state --
      // transcoding a long clip takes seconds -- then run the on-device
      // compress BEFORE the size check, so a large 4K pick gets a chance to
      // shrink under the limit instead of being rejected outright. A thumb
      // is generated from the original file immediately, independent of how
      // long compression takes.
      setAttachments((prev) => [
        ...prev,
        ...videos.map((p) => ({ ...buildAttachment(p.asset, p.pickId), compressing: true })),
      ]);
      for (const p of videos) {
        makeVideoThumb(p.asset.uri).then((thumb) => {
          if (!thumb) return;
          setAttachments((prev) =>
            prev.map((att) =>
              att.pickId === p.pickId ? { ...att, thumbUri: thumb } : att
            )
          );
        });
      }
      for (const p of videos) {
        const compressed = await compressVideoAsset(p.asset, (percent) =>
          setCompressProgress((prev) => ({ ...prev, [p.pickId]: percent }))
        );
        const isTemp = compressed.uri && compressed.uri !== p.asset.uri;
        if (!mountedRef.current) {
          // Composer closed mid-compress: the unmount cleanup already ran.
          if (isTemp) deleteTempFile(compressed.uri);
          return;
        }
        if (isTemp) tempUrisRef.current.add(compressed.uri);
        setCompressProgress((prev) => {
          const next = { ...prev };
          delete next[p.pickId];
          return next;
        });
        const [accepted] = await keepUnderLimit([compressed]);
        if (!accepted) {
          // Still over the limit after compression (or compression wasn't
          // available) -- keepUnderLimit already alerted; drop the tile.
          if (isTemp) {
            tempUrisRef.current.delete(compressed.uri);
            deleteTempFile(compressed.uri);
          }
          setAttachments((prev) => prev.filter((att) => att.pickId !== p.pickId));
          continue;
        }
        setAttachments((prev) =>
          prev.map((att) =>
            att.pickId === p.pickId
              ? { ...att, uri: accepted.uri, compressing: false }
              : att
          )
        );
      }
    } catch (e) {
      setError(pickerErrorMessage(e, t("composer.couldNotOpenPhotos")));
    }
  }

  async function pickAudio() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "audio/*",
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const assets = await keepUnderLimit(result.assets);
      if (!assets.length) return;
      const next = assets.map((a) => ({
        uri: a.uri,
        name: a.name || `audio-${Date.now()}.mp3`,
        title: "",
        alt: "",
        mimeType: a.mimeType || "audio/mpeg",
        kind: "audio",
        thumbUri: null,
        // Shown beside the filename in the composer. The play length isn't
        // known until upload (the server measures it); posts show it.
        size: a.size ?? null,
      }));
      setAttachments((prev) => [...prev, ...next]);
    } catch (e) {
      setError(pickerErrorMessage(e, t("composer.couldNotOpenAudio")));
    }
  }

  // Single "Add media" entry point → a bottom-sheet chooser (photos/videos come
  // from the image picker, audio from the document picker — separate native
  // pickers, so we offer the choice). A custom sheet, not Alert.alert, so the
  // buttons lay out cleanly (Android's native 3-button alert can't be aligned).
  const [mediaSheetOpen, setMediaSheetOpen] = useState(false);
  function pickMedia() {
    setMediaSheetOpen(true);
  }

  // Auto-open the media chooser the moment Media becomes the selected post
  // type -- a Media post obviously means adding media next, so skip the
  // extra tap on "Add media". Guarded so it only fires once per *transition*
  // into Media (not on every re-render while Media stays selected), and
  // skipped entirely when attachments are already present -- e.g. share
  // intake, which seeds `type` to "Media" with files already attached, where
  // popping the chooser again would be asking for MORE media, not helping.
  const autoOpenedMediaRef = useRef(false);
  useEffect(() => {
    if (type !== "Media") {
      autoOpenedMediaRef.current = false;
      return;
    }
    if (autoOpenedMediaRef.current || attachments.length > 0) return;
    autoOpenedMediaRef.current = true;
    setMediaSheetOpen(true);
  }, [type, attachments.length]);

  // Compose grid split: photos/videos as tiles, audio as a list below.
  const visualAttachments = attachments
    .map((att, i) => ({ att, i }))
    .filter(({ att }) => att.kind !== "audio");
  const audioAttachments = attachments
    .map((att, i) => ({ att, i }))
    .filter(({ att }) => att.kind === "audio");

  function removeAttachment(index) {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }

  function updateAttachment(index, patch) {
    setAttachments((prev) => prev.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  }

  // Index of the attachment whose title/alt editor is open, or null.
  const [editingIndex, setEditingIndex] = useState(null);
  // Whether the header image's focus-point editor is open.
  const [editingFeatured, setEditingFeatured] = useState(false);

  // Toolbar's Link button prompt (see TOOLBAR_ACTIONS / the toolbar render below).
  const [linkPromptOpen, setLinkPromptOpen] = useState(false);
  const [linkPromptValue, setLinkPromptValue] = useState("");

  // The Android window doesn't reliably resize for the keyboard under Expo
  // Go, so the content area is padded at the bottom by the measured keyboard
  // inset; keyboard down, it clears the nav-bar safe-area inset instead.
  const { isKeyboardUp, keyboardInset } = useKeyboardInset();
  const insets = useSafeAreaInsets();
  // Some Android keyboards (SwiftKey confirmed) render a suggestion-strip row
  // above the actual keys that isn't included in the WindowInsets-reported
  // keyboard height -- Keyboard.addListener only sees the key rows, not that
  // strip. Confirmed on-device: without this buffer, the sticky bar's top
  // edge lands exactly at the top of the KEYS, with the suggestion strip
  // still covering most of the bar above that. A fixed estimate, not a
  // measured value -- there's no JS-visible signal for the strip's real
  // height, so this may need tuning per-keyboard-app.
  //
  // Android-only: iOS's reported keyboard height already includes its own
  // QuickType suggestion bar, so this buffer only added dead space below the
  // sticky bar there (confirmed on-device -- "three line heights' worth" of
  // empty space between the bar and the keyboard on iOS, while Android's own
  // height was already correct).
  const KEYBOARD_ACCESSORY_BUFFER = Platform.OS === "android" ? 56 : 0;
  const bottomPad = isKeyboardUp
    ? keyboardInset + KEYBOARD_ACCESSORY_BUFFER
    : insets.bottom;

  // Stable idempotency key for this composing session.
  const dedupeKey = useRef(
    `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  ).current;

  const editor = useEditorBridge({
    // Don't blanket-focus the body — only Note focuses it (below); the titled
    // types (Article/Media/Event) focus their title field, so the form opens at
    // the top with fields visible.
    autofocus: false,
    avoidIosKeyboard: true,
    initialContent: "",
    // Give the editor content breathing room from the edge — the WebView has
    // no horizontal padding by default, so text sat flush against the edge.
    bridgeExtensions: [
      ...TenTapStartKit,
      CoreBridge.configureCSS(`
        .ProseMirror { padding: 10px 16px; }
      `),
    ],
  });
  const editorState = useBridgeState(editor);
  const handedOff = useRef(false);
  const scrollViewRef = useRef(null);
  const toolbarBlockRef = useRef(null);

  // Keyboard handoff: a hidden focusable TextInput (rendered below) auto-
  // focuses on mount and raises the soft keyboard. Once the editor's WebView
  // reports ready, move focus into it — the keyboard stays up across the
  // handoff since focus passes straight from one text input to another.
  useEffect(() => {
    if (editorState.isReady && !handedOff.current) {
      handedOff.current = true;
      // Only pull focus into the editor for Notes; other types keep focus on
      // their own native input (title / link URL), which stays visible.
      if (type === "Note") editor.focus();
    }
    // Repost: once the editor is up, drop the source post's excerpt in as a
    // blockquote. Followed by an empty paragraph so the cursor lands below
    // the quote — ready for the user's own comment.
    if (
      editorState.isReady &&
      !repostInjectedRef.current &&
      repostQuoteRef.current.trim()
    ) {
      repostInjectedRef.current = true;
      const escaped = repostQuoteRef.current
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n+/g, "<br>");
      try {
        editor.setContent(`<blockquote><p>${escaped}</p></blockquote><p></p>`);
      } catch {
        // editor not ready or unreachable — skip silently
      }
    }

    // Shared text (from the OS share sheet): seed the body as a paragraph.
    if (
      editorState.isReady &&
      !sharedTextInjectedRef.current &&
      sharedTextRef.current.trim()
    ) {
      sharedTextInjectedRef.current = true;
      const escaped = sharedTextRef.current
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\n+/g, "<br>");
      try {
        editor.setContent(`<p>${escaped}</p>`);
      } catch {
        // editor not ready or unreachable — skip silently
      }
    }
  }, [editorState.isReady, editor]);

  // Media: focus the body once the user has actually picked something,
  // instead of on mount (the media picker sheet already auto-opens on
  // mount for Media -- see the auto-open-media effect below -- so
  // autofocusing the body too would just compete with it for attention).
  const mediaFocusedRef = useRef(false);
  useEffect(() => {
    if (type !== "Media" || mediaFocusedRef.current) return;
    if (attachments.length > 0 && editorState.isReady) {
      mediaFocusedRef.current = true;
      editor.focus();
    }
  }, [type, attachments.length, editorState.isReady, editor]);

  // Scroll the toolbar (and everything below it) to the top of the visible
  // area the moment the body gets focus, so writing has as much open space
  // as possible instead of competing with the fields above for room.
  //
  // Runs on BOTH isFocused and isKeyboardUp, with a short delay -- focus
  // fires before the keyboard finishes animating in, and Android's own
  // "scroll the focused view into view" behavior then runs afterward and
  // can re-scroll past our target, carrying the toolbar off the top of the
  // viewport with it. Re-asserting once the keyboard settles wins that race
  // instead of fighting it.
  useEffect(() => {
    if (!editorState.isFocused || !toolbarBlockRef.current || !scrollViewRef.current) return;
    const timer = setTimeout(() => {
      toolbarBlockRef.current?.measureLayout(
        scrollViewRef.current,
        (x, y) => scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true }),
        () => {}
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [editorState.isFocused, isKeyboardUp]);

  // Link preview: when the user types/pastes a URL in the Link composer, fetch
  // its OG metadata from the server (debounced) and auto-populate the title
  // if blank. The image (if any) is held in state and sent as featuredImage.
  useEffect(() => {
    if (type !== "Link" || !client) {
      setLinkPreview(null);
      return;
    }
    if (!linkHref.trim()) {
      setLinkPreview(null);
      return;
    }
    const href = normalizeHref(linkHref);
    if (!href) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setPreviewing(true);
      try {
        const meta = await client.feeds.getLinkPreview({ url: href });
        if (cancelled) return;
        setLinkPreview(meta || null);
        if (meta?.title && !title) setTitle(meta.title);

        // Auto-populate the editor body with the preview summary if the
        // editor is currently empty. (Matches the web composer's behaviour.)
        // Skip when we have a repost-quote — that's our own injected body,
        // we don't want the preview's summary stomping on it.
        if (meta?.summary && !repostQuoteRef.current.trim()) {
          try {
            const current = (await editor.getText()) || "";
            if (!cancelled && !current.trim()) {
              const escaped = meta.summary
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/\n+/g, "<br>");
              // Drop the preview summary in as a blockquote (it's the source's
              // text, not the user's own), with an empty paragraph after so the
              // cursor lands below — same pattern as the repost quote above.
              editor.setContent(`<blockquote><p>${escaped}</p></blockquote><p></p>`);
            }
          } catch {
            // editor not ready or unreachable — skip silently
          }
        }
      } catch {
        // Non-fatal — preview is enhancement-only.
      } finally {
        if (!cancelled) setPreviewing(false);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // title intentionally not in deps: we only auto-populate it ONCE when
    // preview first arrives; subsequent edits stay the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkHref, type, client]);

  const composable = COMPOSABLE_TYPES.includes(type);

  async function handlePost() {
    setError(null);
    // Titles are mandatory only for Events and Links; Notes, Articles, and
    // Media may go untitled.
    if ((type === "Event" || type === "Link") && !title.trim()) {
      setError(type === "Event" ? t("composer.eventNeedsTitle") : t("composer.linkNeedsTitle"));
      return;
    }
    if (type === "Link") {
      if (!linkHref.trim()) {
        setError(t("composer.addLinkUrl"));
        return;
      }
      if (!normalizeHref(linkHref)) {
        setError(t("composer.invalidUrl"));
        return;
      }
    }
    if (type === "Event" && !startDatePart) {
      setError(t("composer.eventNeedsStart"));
      return;
    }

    let markdown = "";
    try {
      markdown = pmToMarkdown(await editor.getJSON());
    } catch {
      setError(t("composer.couldNotReadEditor"));
      return;
    }
    // Notes require content. Media requires at least one attachment OR text.
    if (type === "Note" && !markdown.trim()) {
      setError(t("composer.writeSomething"));
      return;
    }
    if (type === "Media" && attachments.length === 0 && !markdown.trim()) {
      setError(t("composer.addMediaFirst"));
      return;
    }

    // Auto-target: if the Link's href points at any Kowloon object (post,
    // group, circle, user, page), store its canonical ID in `target` so it's a
    // first-class, durable reference — server-agnostic and independent of the
    // display URL. (See parseKowloonUrl.)
    let target;
    if (type === "Link") {
      const parsed = parseKowloonUrl(normalizeHref(linkHref));
      if (parsed?.id) target = parsed.id;
    }

    // A video still compressing would upload the uncompressed original with
    // no size check -- the Post button is disabled for this too.
    if (attachments.some((a) => a.compressing)) {
      setError(t("composer.waitForCompression"));
      return;
    }

    setPosting(true);
    setUploadProgress({});
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    abortRef.current = controller;
    // Upload once per (audience, uri); reuse the id on retry. Deletes our
    // compressed temp file once its bytes are on the server.
    const uploadOnce = async (opts) => {
      const key = `${audience}|${opts.uri}`;
      const known = uploadedIdsRef.current.get(key);
      if (known) return { file: { id: known } };
      const res = await uploadFile(client, { ...opts, signal: controller?.signal });
      if (res?.file?.id) {
        uploadedIdsRef.current.set(key, res.file.id);
        if (tempUrisRef.current.has(opts.uri)) {
          tempUrisRef.current.delete(opts.uri);
          deleteTempFile(opts.uri);
        }
      }
      return res;
    };
    try {
      // Upload Article's featured image first (if any). The returned file ID
      // is what gets stored on the post — the server presigns a serve URL
      // at read time.
      let articleFeaturedFileId;
      if (
        (type === "Article" || type === "Event") &&
        featuredImage?.uri
      ) {
        try {
          const res = await uploadOnce({
            uri: featuredImage.uri,
            name: featuredImage.name,
            mimeType: featuredImage.mimeType,
            to: audience,
            generateThumbnail: true,
            focus: featuredImage.focus || undefined,
          });
          articleFeaturedFileId = res?.file?.id;
        } catch (e) {
          setError(t("composer.featuredUploadFailed", { error: e?.message || t("composer.unknownError") }));
          return; // posting reset in finally
        }
      }

      // Upload Media attachments in parallel; the server schema stores an
      // array of file IDs but the Create handler also normalizes the
      // { fileId, title, alt } shape (so we match the web's payload).
      let uploadedAttachments;
      if (type === "Media" && attachments.length > 0) {
        try {
          const results = await Promise.all(
            attachments.map((a) =>
              uploadOnce({
                uri: a.uri,
                name: a.name,
                mimeType: a.mimeType,
                // Per-attachment title → File.name, alt text → File.summary.
                // Only a title the person typed -- never the filename.
                title: a.title?.trim() || undefined,
                summary: a.alt?.trim() || undefined,
                to: audience,
                generateThumbnail: a.kind === "image",
                focus: a.kind === "image" ? a.focus || undefined : undefined,
                onProgress: ({ percent }) =>
                  setUploadProgress((prev) => ({ ...prev, [a.uri]: percent })),
              })
            )
          );
          uploadedAttachments = results
            .map((r, i) => ({
              fileId: r?.file?.id,
              title: attachments[i].title?.trim() || undefined,
              alt: attachments[i].alt?.trim() || undefined,
              // Also sent here so a focus changed after a failed post (whose
              // file is reused on retry) still lands on the attachment.
              focus: attachments[i].kind === "image" ? attachments[i].focus || undefined : undefined,
            }))
            .filter((x) => x.fileId);
        } catch (e) {
          setError(t("composer.attachmentUploadFailed", { error: e?.message || t("composer.unknownError") }));
          return; // posting reset in finally
        }
      }

      await client.activities.createPost({
        type,
        title:
          type === "Article" ||
          type === "Link" ||
          type === "Media" ||
          type === "Event"
            ? title.trim() || undefined
            : undefined,
        href: type === "Link" ? normalizeHref(linkHref) : undefined,
        target,
        // featuredImage source per type:
        //   Article / Event — the just-uploaded file ID
        //   Link            — the OG image URL from the preview fetch (server
        //                     downloads and stores it via proxyExternalImage)
        featuredImage:
          type === "Article" || type === "Event"
            ? articleFeaturedFileId || undefined
            : type === "Link"
            ? forcedFeaturedImage || linkPreview?.image || undefined
            : undefined,
        attachments: uploadedAttachments,
        location: location
          ? { type: "Place", name: location.name, lat: location.lat, lon: location.lon }
          : undefined,
        startTime:
          type === "Event"
            ? joinDateTime(startDatePart, startTimePart)
            : undefined,
        endTime:
          type === "Event"
            ? joinDateTime(endDatePart, endTimePart)
            : undefined,
        content: markdown.trim() || undefined,
        contentWarning: contentWarning || undefined,
        sensitive: sensitive && composeHasMedia ? true : undefined,
        to: audience,
        canReply,
        canReact,
        dedupeKey,
      });
      requestFeedRefresh();
      router.back();
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || t("composer.postFailedMessage"));
    } finally {
      // Never leave Post stuck disabled after a failure (harmless after
      // router.back() unmounts us).
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setPosting(false);
    }
  }

  const anyCompressing = attachments.some((a) => a.compressing);

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["top"]}>
      {/* Content area shrinks to clear the keyboard. */}
      <View className="flex-1" style={{ paddingBottom: bottomPad }}>
        {/* Title bar — "Add New [type ▾]" dropdown on the left, Cancel (X) /
            Post (check) icon buttons on the right, replacing the old
            bottom text buttons so they're reachable without scrolling. */}
        <View className="flex-row items-center justify-between px-4 py-3">
          <PostTypeDropdown value={type} onChange={setType} prefix={t("composer.addNew")} />
          <View className="flex-row items-center">
            <Pressable
              onPress={() => router.back()}
              disabled={posting}
              hitSlop={8}
              className="p-2 me-1"
              accessibilityRole="button"
              accessibilityLabel={t("composer.close")}
              accessibilityState={{ disabled: posting }}
            >
              <X size={20} color={solidInk(0.6)} strokeWidth={2} />
            </Pressable>
            <Pressable
              onPress={handlePost}
              disabled={posting || anyCompressing}
              hitSlop={8}
              className="p-2"
              style={{ opacity: posting || anyCompressing ? 0.5 : 1 }}
              accessibilityRole="button"
              accessibilityLabel={posting ? t("composer.posting") : t("composer.post")}
              accessibilityState={{ disabled: posting || anyCompressing, busy: posting }}
            >
              {posting ? (
                <ActivityIndicator size="small" color="#5588b1" />
              ) : (
                <Check size={20} color="#5588b1" strokeWidth={2.5} />
              )}
            </Pressable>
          </View>
        </View>

        {composable && (
          <>
            {/* Hidden keyboard-kicker — only for Note, where the editor is the
                focus target. It raises the keyboard on mount, then focus hands
                off to the editor. Other types autofocus their own visible input
                (title / link URL), which raises the keyboard directly. */}
            {type === "Note" ? (
              <TextInput
                autoFocus
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
              />
            ) : null}
            {/* One scrollable region for the WHOLE composable body -- fields,
                toolbar, editor, audience/icons, advanced -- instead of the
                fields scrolling separately from a fixed-height toolbar+
                editor+controls area below them, which made the lower
                section feel cramped and left Advanced unreachable once the
                keyboard was up. ref + the scroll-to-toolbar-on-focus effect
                above bring the toolbar to the top of the visible area the
                moment the body is focused, so writing gets maximum room;
                scrolling back up to the fields at the top still works at
                any time since it's all one ScrollView now. */}
            <ScrollView
              ref={scrollViewRef}
              style={{ flex: 1 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 4 }}
            >

            {type === "Link" ? (
              <View className="px-4 pt-3">
                <TextInput
                  value={linkHref}
                  onChangeText={(v) => {
                    setLinkHref(v);
                    // A URL error from an earlier Post tap is stale once the
                    // URL changes -- it stayed up even after a valid URL's
                    // preview had loaded (Josh, 12-06).
                    if (error) setError(null);
                  }}
                  placeholder={t("composer.linkUrlExample")}
                  accessibilityLabel={t("composer.linkUrlLabel")}
                  placeholderTextColor={ink(0.35)}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus
                  keyboardType="url"
                  className="bg-base-100 border-2 border-base-300 px-3 py-3 font-ui text-base text-base-content"
                />
                {/* Link preview — auto-fetched from /preview when href
                    changes. On a Repost, forcedFeaturedImage carries the
                    source post's hero so the preview block shows the right
                    image immediately, even before the OG fetch returns. */}
                {previewing || linkPreview || forcedFeaturedImage ? (
                  <View className="flex-row mt-2 bg-base-100 border-2 border-base-300 p-2">
                    {forcedFeaturedImage ? (
                      <Image
                        source={{ uri: forcedFeaturedImage }}
                        className="w-16 h-16 me-3   bg-base-200"
                        resizeMode="cover"
                      />
                    ) : previewing ? (
                      <View className="w-16 h-16 me-3   bg-base-200 items-center justify-center">
                        <ActivityIndicator />
                      </View>
                    ) : linkPreview?.image ? (
                      <Image
                        source={{ uri: linkPreview.image }}
                        className="w-16 h-16 me-3   bg-base-200"
                        resizeMode="cover"
                      />
                    ) : (
                      <View className="w-16 h-16 me-3   bg-base-200" />
                    )}
                    <View className="flex-1">
                      <Text className="font-ui text-[10px] uppercase tracking-[0.14em] text-base-content/45 mb-0.5">
                        {t("composer.linkPreview")}
                      </Text>
                      <Text
                        className="font-ui text-sm text-base-content"
                        numberOfLines={2}
                      >
                        {linkPreview?.title ||
                          title ||
                          (previewing ? t("common.loading") : t("composer.untitled"))}
                      </Text>
                      {linkPreview?.summary ? (
                        <Text
                          className="font-ui text-xs text-base-content/55 mt-0.5"
                          numberOfLines={2}
                          style={dirStyle(linkPreview.summary)}
                        >
                          {linkPreview.summary}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}

            {type === "Article" ||
            type === "Link" ||
            type === "Media" ||
            type === "Event" ? (
              <View className="px-4 pt-3">
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder={
                    type === "Article"
                      ? t("composer.titleArticle")
                      : type === "Event"
                      ? t("composer.titleEvent")
                      : type === "Link"
                      ? t("composer.titleLinkOptional")
                      : t("composer.titleOptional")
                  }
                  accessibilityLabel={t("composer.titleLabel")}
                  placeholderTextColor={ink(0.35)}
                  autoFocus={type === "Article" || type === "Event"}
                  className="bg-base-100 border-2 border-base-300 px-3 py-3 font-ui text-lg text-base-content"
                />
              </View>
            ) : null}

            {type === "Event" ? (
              <View className="px-4 pt-3">
                <View className="mb-2">
                  <DateTimeField
                    label={t("composer.starts")}
                    dateValue={startDatePart}
                    timeValue={startTimePart}
                    onDateChange={handleStartDateChange}
                    onTimeChange={handleStartTimeChange}
                  />
                </View>
                <DateTimeField
                  label={t("composer.endsOptional")}
                  dateValue={endDatePart}
                  timeValue={endTimePart}
                  onDateChange={setEndDatePart}
                  onTimeChange={setEndTimePart}
                />
              </View>
            ) : null}

            {type === "Media" ? (
              <View className="px-4 pt-3">
                {/* Empty: a compact add button so the body editor below stays
                    visible. With attachments: a 2-up thumbnail grid — tap a tile
                    to edit its title/alt, or the X to remove it. */}
                {attachments.length === 0 ? (
                  <Pressable
                    onPress={pickMedia}
                    android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                    className="flex-row items-center justify-center bg-field border border-base-300 py-4"
                    accessibilityRole="button"
                    accessibilityLabel={t("composer.addMediaShort")}
                  >
                    <Text className="text-xl text-base-content/45 leading-none me-2">+</Text>
                    <Text className="font-ui uppercase tracking-[0.14em] text-xs text-base-content/55">
                      {t("composer.addMediaShort")}
                    </Text>
                  </Pressable>
                ) : (
                  <>
                  {/* Photos/videos in the grid; audio listed below it by
                      title/filename (Josh, 12-06). `i` stays the index into
                      `attachments` so edit/remove act on the right item. */}
                  <View className="flex-row flex-wrap -mx-1">
                    {visualAttachments.map(({ att, i }) => (
                      <View key={att.pickId || `${att.uri}-${i}`} className="w-1/2 p-1">
                        <Pressable
                          onPress={() => setEditingIndex(i)}
                          android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                          style={{ aspectRatio: 1 }}
                          className="bg-base-200 overflow-hidden"
                          accessibilityRole="button"
                          accessibilityLabel={
                            att.kind !== "audio" && !att.alt?.trim()
                              ? t("composer.a11y.editAttachmentNoAlt")
                              : t("composer.a11y.editAttachment")
                          }
                        >
                          {att.thumbUri ? (
                            <Image
                              source={{ uri: att.thumbUri }}
                              style={{ width: "100%", height: "100%" }}
                              resizeMode="cover"
                            />
                          ) : (
                            <View className="flex-1 items-center justify-center">
                              <Text className="text-2xl text-base-content/40">
                                {att.kind === "audio" ? "♪" : "▶"}
                              </Text>
                              <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/45 mt-1">
                                {att.kind === "audio" ? t("composer.mediaKind.audio") : t("composer.mediaKind.video")}
                              </Text>
                            </View>
                          )}
                          {att.kind === "video" && att.thumbUri ? (
                            <View className="absolute inset-0 items-center justify-center">
                              <View className="w-9 h-9 bg-black/50 items-center justify-center">
                                <Text className="text-white text-base">▶</Text>
                              </View>
                            </View>
                          ) : null}
                          {att.kind !== "audio" && !att.alt?.trim() ? (
                            <View className="absolute bottom-1 start-1 bg-black/55 px-1.5 py-0.5">
                              <Text className="font-ui text-[9px] tracking-wider text-white">
                                {t("composer.altMissing")}
                              </Text>
                            </View>
                          ) : null}
                          {posting &&
                          uploadProgress[att.uri] != null &&
                          uploadProgress[att.uri] < 100 ? (
                            <View className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                              <View
                                className="h-full bg-primary"
                                style={{ width: `${uploadProgress[att.uri]}%` }}
                              />
                            </View>
                          ) : null}
                          {/* #80: on-device compression runs while the tile is
                              already showing (picking a long clip takes seconds). */}
                          {att.compressing ? (
                            <View className="absolute inset-0 bg-black/45 items-center justify-center">
                              <ActivityIndicator color="#fff" />
                              <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-white mt-1">
                                {compressProgress[att.pickId] != null
                                  ? t("composer.compressingPercent", { percent: compressProgress[att.pickId] })
                                  : t("composer.compressing")}
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>
                        {/* Quick remove — no need to open the editor. */}
                        <Pressable
                          onPress={() => removeAttachment(i)}
                          hitSlop={8}
                          className="absolute top-2 end-2 w-6 h-6 bg-black/60 items-center justify-center"
                          accessibilityRole="button"
                          accessibilityLabel={t("composer.a11y.removeAttachment")}
                        >
                          <Text className="text-white text-xs leading-none">✕</Text>
                        </Pressable>
                      </View>
                    ))}
                    <View className="w-1/2 p-1">
                      <Pressable
                        onPress={pickMedia}
                        android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                        style={{ aspectRatio: 1 }}
                        className="bg-field border border-base-300 items-center justify-center"
                        accessibilityRole="button"
                        accessibilityLabel={t("composer.addMediaShort")}
                      >
                        <Text className="text-3xl text-base-content/40 leading-none">
                          +
                        </Text>
                        <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/55 mt-1">
                          {t("common.add")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                  {audioAttachments.length > 0 ? (
                    <View className="mt-2">
                      {audioAttachments.map(({ att, i }) => (
                        <View
                          key={att.pickId || `${att.uri}-${i}`}
                          className="flex-row items-center border border-base-300 mb-2"
                        >
                          <Pressable
                            onPress={() => setEditingIndex(i)}
                            android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                            className="flex-1 flex-row items-center px-3 py-3 min-w-0"
                            accessibilityRole="button"
                            accessibilityLabel={t("composer.a11y.editAttachment")}
                          >
                            <Music size={18} color={ink(0.55)} strokeWidth={1.75} />
                            <View className="flex-1 min-w-0 ms-3">
                              <Text className="font-ui text-sm text-base-content" numberOfLines={1}>
                                {att.title?.trim() || att.name}
                              </Text>
                              <Text className="font-ui text-[11px] text-base-content/50 mt-0.5" numberOfLines={1}>
                                {[att.title?.trim() ? att.name : null, formatDuration(att.duration), formatBytes(att.size)]
                                  .filter(Boolean)
                                  .join("  -  ")}
                              </Text>
                            </View>
                          </Pressable>
                          {posting &&
                          uploadProgress[att.uri] != null &&
                          uploadProgress[att.uri] < 100 ? (
                            <View className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
                              <View
                                className="h-full bg-primary"
                                style={{ width: `${uploadProgress[att.uri]}%` }}
                              />
                            </View>
                          ) : null}
                          <Pressable
                            onPress={() => removeAttachment(i)}
                            hitSlop={8}
                            className="px-3 py-3"
                            accessibilityRole="button"
                            accessibilityLabel={t("composer.a11y.removeAttachment")}
                          >
                            <X size={16} color={ink(0.55)} strokeWidth={2} />
                          </Pressable>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  </>
                )}
              </View>
            ) : null}

            {/* The "add" trigger lives as an icon on the audience bar below
                (see pickFeaturedImage there) -- this only renders the
                preview once one's actually picked. */}
            {(type === "Article" || type === "Event") && featuredImage ? (
              <View className="px-4 pt-3">
                <View className="bg-field">
                  <Pressable
                    onPress={() => setEditingFeatured(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t("composer.a11y.setHeaderFocus")}
                  >
                    <HeaderImage uri={featuredImage.uri} info={{ focus: featuredImage.focus }} />
                  </Pressable>
                  <Pressable
                    onPress={() => setFeaturedImage(null)}
                    hitSlop={6}
                    className="absolute top-1.5 end-1.5 bg-black/65 rounded-full p-1"
                    accessibilityRole="button"
                    accessibilityLabel={t("composer.removeFeaturedImage")}
                  >
                    <X size={14} color="white" strokeWidth={2.5} />
                  </Pressable>
                </View>
              </View>
            ) : null}

            {error ? (
              <Text className="font-ui text-sm text-error px-4 pt-3">
                {error}
              </Text>
            ) : null}

            {/* Formatting toolbar — a STATIC bar in normal layout flow directly
                above the editor, not a floating overlay pinned above the
                keyboard. Two independent Android bugs made the floating-overlay
                version unworkable: (1) the keyboard-visibility signal both
                tentap's own internal detector and this screen's own
                useKeyboardInset hook depend on (windowSoftInputMode=adjustResize
                + keyboardDidShow) is broken by Android 15+'s edge-to-edge
                display, default-on as of RN 0.86 / Expo SDK 57; (2) even once
                correctly positioned, a long-standing RN/Android issue (WebView
                siblings can visually cover other views regardless of document
                order or zIndex -- facebook/react-native#11976 et al.) meant an
                absolutely-positioned overlay sitting near the WebView-based
                editor rendered its border but never its fill or icons. Placing
                the toolbar in normal flow, pushing the editor down instead of
                floating over it, sidesteps both -- no overlap with the WebView,
                no dependency on keyboard-visibility detection at all. Always
                shown (no hidden/focus logic) since it now costs real screen
                space only while a body-editor type is open.

                Custom-built, not tentap's own <Toolbar> -- see TOOLBAR_ACTIONS
                above for why. flex-row flex-wrap gives real responsive
                wrapping (unlike tentap's internal horizontal FlatList, which
                can't wrap at all), matching web's flex-wrap toolbar exactly
                rather than a hand-split fixed two-row approximation. */}
            <View ref={toolbarBlockRef} className="mt-3 border-b border-base-300 flex-row flex-wrap items-center">
              {TOOLBAR_ACTIONS.map(({ key, Icon, labelKey, onPress, isActive, isDisabled }) => {
                const active = isActive(editorState);
                const disabled = isDisabled(editorState);
                return (
                  <Pressable
                    key={key}
                    onPress={() => onPress(editor)}
                    disabled={disabled}
                    hitSlop={4}
                    className="px-2.5 py-2"
                    style={{ opacity: disabled ? 0.3 : 1 }}
                    accessibilityRole="button"
                    accessibilityLabel={t(labelKey)}
                    accessibilityState={{ selected: !!active, disabled: !!disabled }}
                  >
                    <Icon size={ICON_SIZE} color={active ? "#5588b1" : solidInk(0.6)} strokeWidth={2} />
                  </Pressable>
                );
              })}

              {/* Link — comes last, matching web. Opens a URL prompt (RN
                  has no window.prompt), same as web's window.prompt-then-
                  setLink flow. Unlink button appears only while a link is
                  active, matching web's conditional Link2Off button. */}
              <Pressable
                onPress={() => { setLinkPromptValue(editorState.activeLink || ""); setLinkPromptOpen(true); }}
                hitSlop={4}
                className="px-2.5 py-2"
                accessibilityRole="button"
                accessibilityLabel={t("editor.link")}
                accessibilityState={{ selected: !!editorState.isLinkActive }}
              >
                <Link2 size={ICON_SIZE} color={editorState.isLinkActive ? "#5588b1" : solidInk(0.6)} strokeWidth={2} />
              </Pressable>
              {editorState.isLinkActive ? (
                <Pressable
                  onPress={() => editor.setLink("")}
                  hitSlop={4}
                  className="px-2.5 py-2"
                  accessibilityRole="button"
                  accessibilityLabel={t("editor.unlink")}
                >
                  <Link2Off size={ICON_SIZE} color={solidInk(0.6)} strokeWidth={2} />
                </Pressable>
              ) : null}
            </View>

            {/* Link URL prompt — RN has no window.prompt equivalent that
                works on both platforms (Alert.prompt is iOS-only). */}
            <Modal
              visible={linkPromptOpen}
              transparent
              animationType="fade"
              onRequestClose={() => setLinkPromptOpen(false)}
              statusBarTranslucent
            >
              <Pressable
                onPress={() => setLinkPromptOpen(false)}
                className="flex-1 bg-black/40 items-center justify-center px-8"
              >
                <Pressable onPress={() => {}} className="w-full bg-base-100 p-4">
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/55 mb-3">
                    {t("editor.enterUrl")}
                  </Text>
                  <TextInput
                    value={linkPromptValue}
                    onChangeText={setLinkPromptValue}
                    placeholder={t("editor.urlPlaceholder")}
                    accessibilityLabel={t("editor.enterUrl")}
                    placeholderTextColor={ink(0.35)}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    autoFocus
                    className="border-b border-base-300 px-0 py-2.5 font-ui text-base text-base-content mb-4"
                  />
                  <View className="flex-row justify-end gap-4">
                    <Pressable onPress={() => setLinkPromptOpen(false)} className="px-3 py-2" accessibilityRole="button">
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/60">
                        {t("common.cancel")}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { editor.setLink(linkPromptValue.trim()); setLinkPromptOpen(false); }}
                      className="px-3 py-2"
                      accessibilityRole="button"
                    >
                      <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-primary">
                        {t("editor.setLink")}
                      </Text>
                    </Pressable>
                  </View>
                </Pressable>
              </Pressable>
            </Modal>

            {/* Editor body — fills the space between the fields above and the
                controls below, and scrolls INTERNALLY (issue #76).
                scrollEnabled/nestedScrollEnabled turn on the WebView's own
                scroll (10tap disables it by default), so long text scrolls in
                place instead of the parent stealing the gesture, and the field
                stays a sensible height instead of growing to thousands of px.

                opacity: 0.99 here is deliberate, not a typo -- confirmed via
                on-device layout measurements that the sticky audience/image/
                location bar below is positioned EXACTLY where it should be
                (its measured y/height land precisely at the container's
                bottom edge, keyboard up or down) but simply isn't painted
                once the keyboard opens. That's the same underlying Android
                bug already root-caused for the toolbar (a WebView's
                hardware-accelerated layer can visually cover sibling views
                regardless of paint order -- facebook/react-native#11976),
                just triggered by the keyboard-open relayout instead of an
                absolute overlay this time. Forcing this View off Android's
                fast/hardware-layer compositing path (any opacity < 1 does
                this) is the standard, widely-documented fix -- imperceptible
                visually, but stops the WebView from punching through its
                siblings. */}
            <View className="mx-4 mt-2" style={{ minHeight: 400, opacity: 0.99 }}>
              <RichText
                editor={editor}
                scrollEnabled
                nestedScrollEnabled
              />
            </View>

            {/* Advanced — reply/react scope. Stays inside the scrollable
                area (unlike the audience/icons bar below, which is sticky) --
                this is a secondary, expand-to-see control, not something
                that needs to stay visible while writing. */}
            <View className="px-4 pb-3">
              <ReplyReactScope
                audience={audience}
                canReply={canReply}
                canReact={canReact}
                onChangeReply={setCanReply}
                onChangeReact={setCanReact}
              />
            </View>
            </ScrollView>

            {/* Audience + featured image / location icons — sticky, pinned
                to the bottom of the visible area (above the keyboard, via
                the parent's paddingBottom: bottomPad) even while scrolling
                or typing, the way the toolbar used to try to be. Being a
                plain flex sibling AFTER the ScrollView (not an absolutely-
                positioned overlay) turned out NOT to be enough on its own --
                on-device testing showed this bar was correctly positioned
                but simply unpainted once the keyboard opened, the same
                WebView-covers-siblings issue that broke the toolbar's
                floating version, just triggered by the keyboard-open
                relayout instead of overlap. Fixed via the opacity: 0.99 on
                the editor's wrapper below, not by anything here -- see that
                comment for the real explanation. Cancel/Post moved to the
                header (X / check, top right). Location stays universal (any
                post type); featured image only for Article/Event, matching
                its own preview block above. */}
            <View className="flex-row items-center px-4 py-1.5 border-t border-base-300">
              <View className="flex-1 me-2">
                <AudienceSelector
                  value={audience}
                  constrainTo={constrainAudience}
                  onChange={(v) => {
                    setAudience(v);
                    setCanReply(v);
                    setCanReact(v);
                  }}
                  compact
                />
              </View>
              {type === "Article" || type === "Event" ? (
                <Pressable
                  onPress={pickFeaturedImage}
                  hitSlop={8}
                  className="p-2"
                  accessibilityRole="button"
                  accessibilityLabel={t("composer.addFeaturedImage")}
                  accessibilityState={{ selected: !!featuredImage }}
                >
                  <ImageIcon
                    size={20}
                    color={featuredImage ? "#5588b1" : solidInk(0.6)}
                    strokeWidth={2}
                  />
                </Pressable>
              ) : null}
              <ContentWarningButton
                value={contentWarning}
                sensitive={sensitive && composeHasMedia}
                onPress={() => setCwOpen(true)}
              />
              <LocationField value={location} onChange={setLocation} iconOnly />
            </View>
          </>
        )}
      </View>

      {cwOpen ? (
        <ContentWarningSheet
          visible
          value={contentWarning}
          sensitive={sensitive}
          showSensitive={composeHasMedia}
          onClose={() => setCwOpen(false)}
          onDone={(next, blur) => {
            setContentWarning(next);
            setSensitive(!!blur);
            setCwOpen(false);
          }}
        />
      ) : null}

      {/* Add-media chooser — a centered dialog (not Alert.alert, whose Android
          3-button layout can't be aligned). Launch the picker just after the
          dialog closes to avoid the Android modal-dismiss / picker-open race. */}
      <Modal
        visible={mediaSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMediaSheetOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          className="flex-1 bg-black/40 items-center justify-center px-8"
          onPress={() => setMediaSheetOpen(false)}
        >
          <Pressable onPress={() => {}} className="w-full max-w-sm bg-base-100">
            <View className="px-5 py-3 bg-secondary">
              <Text className="font-ui text-lg text-secondary-content" accessibilityRole="header">
                {t("composer.addMediaShort")}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setMediaSheetOpen(false);
                setTimeout(pickPhotosOrVideos, 180);
              }}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-5 py-4 border-b border-base-200"
              accessibilityRole="button"
            >
              <Images size={20} color={ink(0.7)} strokeWidth={1.75} />
              <Text className="font-ui text-base text-base-content ms-3">{t("composer.addPhotoOrVideo")}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMediaSheetOpen(false);
                setTimeout(pickAudio, 180);
              }}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-5 py-4 border-b border-base-200"
              accessibilityRole="button"
            >
              <Music size={20} color={ink(0.7)} strokeWidth={1.75} />
              <Text className="font-ui text-base text-base-content ms-3">{t("composer.addAudio")}</Text>
            </Pressable>
            <Pressable
              onPress={() => setMediaSheetOpen(false)}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="px-5 py-4"
              accessibilityRole="button"
            >
              <Text className="font-ui text-base text-base-content/55">{t("common.cancel")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Per-attachment editor — larger preview + title / alt text + delete. */}
      <Modal
        visible={editingIndex !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingIndex(null)}
        statusBarTranslucent
      >
        <Pressable
          className="flex-1 bg-black/40 items-center justify-center px-6"
          style={{ paddingBottom: keyboardInset }}
          onPress={() => setEditingIndex(null)}
        >
            <Pressable onPress={() => {}} className="w-full max-w-sm bg-base-100">
              {editingIndex !== null && attachments[editingIndex] ? (
                <>
                  {attachments[editingIndex].kind === "image" ? (
                    <View className="px-5 pt-5">
                      <FocusPicker
                        uri={attachments[editingIndex].uri}
                        focus={attachments[editingIndex].focus || null}
                        onChange={(focus) => updateAttachment(editingIndex, { focus })}
                      />
                    </View>
                  ) : attachments[editingIndex].thumbUri ? (
                    <Image
                      source={{ uri: attachments[editingIndex].thumbUri }}
                      style={{ width: "100%", height: 200 }}
                      resizeMode="cover"
                    />
                  ) : attachments[editingIndex].kind === "audio" ? (
                    // Audio: the file's name (and size) so you know which
                    // clip you're titling.
                    <View className="flex-row items-center bg-base-200 px-5 py-5">
                      <Music size={28} color={ink(0.55)} strokeWidth={1.75} />
                      <View className="flex-1 min-w-0 ms-4">
                        <Text className="font-ui text-base text-base-content" numberOfLines={2}>
                          {attachments[editingIndex].name}
                        </Text>
                        {formatBytes(attachments[editingIndex].size) ? (
                          <Text className="font-ui text-xs text-base-content/55 mt-0.5">
                            {formatBytes(attachments[editingIndex].size)}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    <View
                      style={{ height: 120 }}
                      className="bg-base-200 items-center justify-center"
                    >
                      <Text className="text-4xl text-base-content/40">
                        {attachments[editingIndex].kind === "audio" ? "♪" : "▶"}
                      </Text>
                    </View>
                  )}
                  <View className="p-5">
                    <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
                      {t("composer.fieldTitle")}
                    </Text>
                    <TextInput
                      value={attachments[editingIndex].title}
                      onChangeText={(v) => updateAttachment(editingIndex, { title: v })}
                      placeholder={t("composer.titleOptional")}
                      accessibilityLabel={t("composer.attachmentTitleLabel")}
                      placeholderTextColor={ink(0.35)}
                      className="bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content mb-4"
                    />
                    <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
                      {t("composer.altText")}
                    </Text>
                    <TextInput
                      value={attachments[editingIndex].alt}
                      onChangeText={(v) => updateAttachment(editingIndex, { alt: v })}
                      placeholder={t("composer.altPlaceholder")}
                      accessibilityLabel={t("composer.attachmentAltLabel")}
                      placeholderTextColor={ink(0.35)}
                      multiline
                      style={{ minHeight: 64 }}
                      className="bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
                    />
                    <View className="flex-row items-center justify-between mt-5">
                      <Pressable
                        onPress={() => {
                          const idx = editingIndex;
                          setEditingIndex(null);
                          removeAttachment(idx);
                        }}
                        hitSlop={6}
                        className="px-2 py-2"
                        accessibilityRole="button"
                      >
                        <Text className="font-ui uppercase tracking-[0.14em] text-xs text-error">
                          {t("common.delete")}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setEditingIndex(null)}
                        android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                        className="px-6 py-2.5 bg-primary"
                        accessibilityRole="button"
                      >
                        <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
                          {t("common.done")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              ) : null}
            </Pressable>
          </Pressable>
      </Modal>

      {/* Header image focus point -- same picker as attachments. */}
      <Modal
        visible={editingFeatured && !!featuredImage}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingFeatured(false)}
        statusBarTranslucent
      >
        <Pressable
          className="flex-1 bg-black/40 items-center justify-center px-6"
          onPress={() => setEditingFeatured(false)}
        >
          <Pressable onPress={() => {}} className="w-full max-w-sm bg-base-100 p-5">
            {featuredImage ? (
              <FocusPicker
                uri={featuredImage.uri}
                focus={featuredImage.focus || null}
                onChange={(focus) => setFeaturedImage((prev) => (prev ? { ...prev, focus } : prev))}
              />
            ) : null}
            <View className="flex-row justify-end mt-5">
              <Pressable
                onPress={() => setEditingFeatured(false)}
                android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                className="px-6 py-2.5 bg-primary"
                accessibilityRole="button"
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">{t("common.done")}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
