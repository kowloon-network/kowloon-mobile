// Content warnings -- everything the app shows for them lives here, so a
// post looks the same in every feed, on the post screen, in replies and on
// Discover. The rule itself (show / warn / hide, blur) is shared with the
// web in @kowloon/client getContentWarningDecision().
//
//   useContentWarning(post) -> { stage, decision, reveal, mediaHidden, revealMedia }
//     stage: "hidden"  -- reader chose Hide for one of its categories:
//                         render <HiddenPostLine> instead of the post
//            "warned"  -- render the author row, then <WarningBar> instead
//                         of title, body and media
//            "open"    -- render the post (with <WarningChip> above the body)
//   mediaHidden: photos/video are marked sensitive -- cover them with
//                <SensitiveCover> until tapped.
//
// Plus the composer pieces: <ContentWarningButton> (toolbar icon) opens
// <ContentWarningSheet> (categories, note, blur toggle).

import { useCallback, useEffect, useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { TriangleAlert, EyeOff } from "lucide-react-native";
import {
  CW_CATEGORIES,
  CW_NOTE_MAX,
  contentWarningCategoryLabel,
  getContentWarningDecision,
} from "@kowloon/client";
import { useTranslation } from "react-i18next";
import { useActiveClient } from "../../lib/useActiveClient.js";
import { useInk } from "../../lib/useInk.js";
import { useKeyboardInset } from "../../lib/useKeyboardInset.js";
import { dirStyle } from "../../lib/textDirection.js";
// ── Reading ─────────────────────────────────────────────────────────────────

export function useContentWarning(post) {
  const { t } = useTranslation();
  const client = useActiveClient();
  const user = client?.auth?.getUser?.() || null;
  const decision = getContentWarningDecision(post, { prefs: user?.prefs, viewerId: user?.id, t });
  const initial = decision.mode === "hide" ? "hidden" : decision.mode === "warn" ? "warned" : "open";
  const [stage, setStage] = useState(initial);
  const [mediaShown, setMediaShown] = useState(false);

  // A different post (recycled list cell) or a changed preference starts over.
  const key = `${post?.id}|${initial}`;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setStage(initial);
    setMediaShown(false);
  }

  const reveal = useCallback(
    () => setStage((s) => (s === "hidden" ? "warned" : "open")),
    []
  );
  const revealMedia = useCallback(() => setMediaShown(true), []);

  return {
    decision,
    stage,
    reveal,
    mediaHidden: decision.blurMedia && !mediaShown,
    revealMedia,
  };
}

// One collapsed line in place of a post the reader chose to hide.
export function HiddenPostLine({ label, onShow, compact = false }) {
  const { t } = useTranslation();
  const ink = useInk();
  return (
    <View className={`flex-row items-center bg-base-100 ${compact ? "py-1" : "px-5 py-3"}`}>
      <EyeOff size={15} color={ink(0.45)} />
      <Text className="flex-1 font-ui text-sm text-base-content/55 ms-2" numberOfLines={1}>
        {label || t("post.cw.postHidden")}
      </Text>
      <Pressable onPress={onShow} hitSlop={8} className="px-2 py-1" accessibilityRole="button">
        <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content/70">{t("post.cw.show")}</Text>
      </Pressable>
    </View>
  );
}

// The bar that stands in for a warned post's title, body and media.
export function WarningBar({ decision, onShow, noun = "post" }) {
  const { t } = useTranslation();
  const ink = useInk();
  return (
    <View className="border border-base-300 bg-base-200 px-4 py-3 mb-2">
      <View className="flex-row items-start">
        <TriangleAlert size={16} color={ink(0.6)} style={{ marginTop: 2 }} />
        <View className="flex-1 ms-2">
          <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/55">
            {t("post.cw.title")}
          </Text>
          <Text className="font-ui text-base text-base-content mt-0.5">{decision.label}</Text>
          {decision.byModerator ? (
            <Text className="font-ui text-xs text-base-content/50 mt-1">{t("post.cw.addedByModerator")}</Text>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={onShow}
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        accessibilityRole="button"
        className="self-start mt-3 px-4 py-2 bg-base-100 border border-base-300"
      >
        <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
          {noun === "reply" ? t("post.cw.showReply") : t("post.cw.showPost")}
        </Text>
      </Pressable>
    </View>
  );
}

// Small label above the body of a post that is shown but carries a warning
// (the reader chose Show, they opened it, or it's their own post).
export function WarningChip({ decision }) {
  const { t } = useTranslation();
  const ink = useInk();
  if (!decision?.hasWarning) return null;
  return (
    <View className="flex-row items-center mb-2">
      <TriangleAlert size={12} color={ink(0.5)} />
      <Text className="font-ui text-xs text-base-content/55 ms-1.5 shrink" numberOfLines={2}>
        {decision.byModerator
          ? t("post.cw.chipByModerator", { label: decision.label })
          : decision.label}
      </Text>
    </View>
  );
}

// Covers photos and video marked sensitive until tapped. Children keep
// their own size; the cover sits on top of them.
export function SensitiveCover({ hidden, onReveal, children, style, className = "" }) {
  const { t } = useTranslation();
  const ink = useInk();
  if (!hidden) return children;
  return (
    <View className={`relative overflow-hidden ${className}`} style={style}>
      {children}
      <Pressable
        onPress={onReveal}
        accessibilityRole="button"
        className="absolute inset-0 bg-base-300 items-center justify-center px-4"
        style={{ minHeight: 120 }}
      >
        <EyeOff size={22} color={ink(0.55)} />
        <Text className="font-ui text-sm text-base-content/70 mt-2 text-center">
          {t("post.cw.sensitiveTap")}
        </Text>
      </Pressable>
    </View>
  );
}

// ── Writing ─────────────────────────────────────────────────────────────────

const hasWarning = (v) => !!(v && ((v.categories && v.categories.length) || v.note));

// Toolbar icon. Tinted when a warning (or blur) is set.
export function ContentWarningButton({ value, sensitive, onPress, size = 20 }) {
  const { t } = useTranslation();
  const ink = useInk();
  const active = hasWarning(value) || !!sensitive;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      className="p-2"
      accessibilityRole="button"
      accessibilityLabel={active ? t("post.cw.a11y.set") : t("post.cw.a11y.add")}
    >
      <TriangleAlert size={size} color={active ? "#c0841a" : ink(0.6)} strokeWidth={2} />
    </Pressable>
  );
}

/**
 * The picker. Edits a draft and hands it back on Done.
 * @param {boolean} visible
 * @param {{categories:string[], note:string}|null} value
 * @param {boolean} sensitive
 * @param {boolean} showSensitive -- offer "Blur photos" (the post has media)
 * @param {boolean} locked -- a moderator added it; the author can't change it
 * @param {(cw, sensitive) => void} onDone
 * @param {() => void} onClose
 * @param {string} [title]
 * @param {string} [doneLabel]
 * @param {boolean} [allowRemove] -- show "Remove warning" (moderator tool)
 */
export function ContentWarningSheet({
  visible,
  value,
  sensitive,
  showSensitive,
  locked = false,
  onDone,
  onClose,
  title,
  doneLabel,
  allowRemove = false,
  busy = false,
}) {
  const { t } = useTranslation();
  title = title ?? t("post.cw.title");
  doneLabel = doneLabel ?? t("common.done");
  const ink = useInk();
  const { keyboardInset } = useKeyboardInset();
  const [cats, setCats] = useState(value?.categories || []);
  const [note, setNote] = useState(value?.note || "");
  const [blur, setBlur] = useState(!!sensitive);

  // Start from the current value each time the sheet opens.
  useEffect(() => {
    if (visible) {
      setCats(value?.categories || []);
      setNote(value?.note || "");
      setBlur(!!sensitive);
    }
  }, [visible]);

  const toggle = (k) => setCats((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));

  const done = () => {
    const trimmed = note.trim().slice(0, CW_NOTE_MAX);
    const cw = cats.length || trimmed ? { categories: cats, note: trimmed } : null;
    onDone?.(cw, showSensitive ? blur : false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        className="flex-1 bg-black/40 items-center justify-center px-6"
        style={{ paddingBottom: keyboardInset }}
        onPress={onClose}
        accessible={false}
      >
        <Pressable onPress={() => {}} className="w-full max-w-sm bg-base-100" accessible={false}>
          <View className="px-5 py-3 bg-secondary">
            <Text accessibilityRole="header" className="font-ui text-lg text-secondary-content" style={dirStyle(title)}>{title}</Text>
          </View>
          {locked ? (
            <View className="p-5">
              <Text className="font-ui text-base text-base-content">
                {t("post.cw.lockedNotice")}
              </Text>
              <View className="flex-row justify-end mt-5">
                <Pressable onPress={onClose} className="px-6 py-2.5 bg-primary" accessibilityRole="button">
                  <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">{t("common.ok")}</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View className="p-5">
              <Text className="font-ui text-sm text-base-content/60 mb-3">
                {t("post.cw.intro")}
              </Text>
              <View className="flex-row flex-wrap" style={{ gap: 6 }}>
                {CW_CATEGORIES.map((c) => {
                  const on = cats.includes(c.key);
                  return (
                    <Pressable
                      // Remount on toggle: Android won't repaint a toggled
                      // background on a ripple Pressable in place.
                      key={`${c.key}-${on}`}
                      onPress={() => toggle(c.key)}
                      className={`px-3 py-1.5 border ${on ? "bg-primary border-primary" : "bg-base-100 border-base-300"}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                    >
                      {/* White on the blue chip in both modes (Josh, 12-06): the
                          dark-mode primary-content token is near-black. */}
                      <Text className={`font-ui text-sm ${on ? "text-white" : "text-base-content"}`}>
                        {contentWarningCategoryLabel(c.key, t)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mt-4 mb-1.5">
                {t("post.cw.noteLabel")}
              </Text>
              <TextInput
                value={note}
                onChangeText={(v) => setNote(v.slice(0, CW_NOTE_MAX))}
                placeholder={t("post.cw.notePlaceholder")}
                accessibilityLabel={t("post.cw.noteLabel")}
                placeholderTextColor={ink(0.35)}
                maxLength={CW_NOTE_MAX}
                className="bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
              />
              {showSensitive ? (
                <View className="flex-row items-center justify-between mt-4">
                  <Text className="font-ui text-base text-base-content flex-1 me-3">{t("post.cw.blur")}</Text>
                  <Switch value={blur} onValueChange={setBlur} accessibilityLabel={t("post.cw.blur")} />
                </View>
              ) : null}
              <View className="flex-row items-center justify-between mt-5">
                <Pressable
                  onPress={() => {
                    if (allowRemove) {
                      onDone?.(null, false);
                    } else {
                      setCats([]);
                      setNote("");
                      setBlur(false);
                    }
                  }}
                  hitSlop={6}
                  className="px-2 py-2"
                  accessibilityRole="button"
                >
                  <Text className="font-ui uppercase tracking-[0.14em] text-xs text-base-content/60">
                    {allowRemove ? t("post.cw.removeWarning") : t("common.clear")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={busy ? undefined : done}
                  android_ripple={{ color: "rgba(0,0,0,0.08)" }}
                  accessibilityRole="button"
                  accessibilityState={{ busy }}
                  className={`px-6 py-2.5 bg-primary ${busy ? "opacity-60" : ""}`}
                >
                  <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
                    {doneLabel}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ── Discover cards ──────────────────────────────────────────────────────────
// Discover items are compact cards (author under `actor`). A card for a post
// behind a warning shows the warning in place of its text and picture; a
// card for a post with sensitive photos drops the picture.

export function useDiscoverWarning(item) {
  const { t } = useTranslation();
  const client = useActiveClient();
  const user = client?.auth?.getUser?.() || null;
  if (item?.refType && item.refType !== "Post") return { covered: false, noImage: false, label: "" };
  const d = getContentWarningDecision(
    { ...item, actorId: item?.actorId || item?.actor?.id },
    { prefs: user?.prefs, viewerId: user?.id, t }
  );
  return { covered: d.mode !== "show", noImage: d.mode !== "show" || d.blurMedia, label: d.label };
}

// Stand-in for a Discover card's text and picture. Fills its parent.
export function WarningTile({ label, small = false }) {
  const { t } = useTranslation();
  const ink = useInk();
  return (
    <View className="flex-1 bg-base-200 p-3">
      <View className="flex-row items-center mb-1.5">
        <TriangleAlert size={small ? 11 : 13} color={ink(0.55)} />
        <Text className="font-ui uppercase tracking-[0.16em] text-[9px] text-base-content/55 ms-1.5">
          {t("post.cw.title")}
        </Text>
      </View>
      {label ? (
        <Text
          className={`font-ui ${small ? "text-[11px]" : "text-[13px]"} text-base-content leading-snug`}
          numberOfLines={small ? 4 : 5}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );
}
