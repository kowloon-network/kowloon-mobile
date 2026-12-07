// ReactButton — emoji reaction picker for posts and replies.
//
// Tap the smiley → inline horizontal emoji row pops above the button.
// Long-press → bottom-sheet picker (room to grow once the server's emoji set
// expands beyond six). The inline row is enough for the default set; the
// sheet is a future expansion point.
//
// Emoji list is fetched from server settings once per session and cached
// module-level. On failure we fall back to a sensible default set.

import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { SafeAreaView } from "react-native-safe-area-context";
import { Smile } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useInk } from "../../lib/useInk.js";
import { dirStyle } from "../../lib/textDirection.js";
const PICKER_CELL = 44;

const DEFAULT_EMOJIS = [
  { emoji: "👍", name: "Like" },
  { emoji: "❤️", name: "Love" },
  { emoji: "😂", name: "Laugh" },
  { emoji: "😮", name: "Shocked" },
  { emoji: "😭", name: "Sad" },
  { emoji: "🤬", name: "Angry" },
];

// Keyed by server baseUrl: each server has its own reactEmojis setting, so a
// single module-level cache leaked server A's set into account B's posts.
const emojiCache = new Map(); // baseUrl -> emoji list
const fetchPromises = new Map(); // baseUrl -> in-flight promise
function cachedEmojisFor(client) {
  return emojiCache.get(client?.http?.baseUrl || "") || null;
}
async function getEmojis(client) {
  const key = client?.http?.baseUrl || "";
  if (emojiCache.has(key)) return emojiCache.get(key);
  if (!fetchPromises.has(key)) {
    fetchPromises.set(
      key,
      client.feeds
        .getServerInfo()
        .then((info) => {
          const list = info?.settings?.reactEmojis?.length
            ? info.settings.reactEmojis
            : DEFAULT_EMOJIS;
          emojiCache.set(key, list);
          return list;
        })
        .catch(() => {
          emojiCache.set(key, DEFAULT_EMOJIS);
          return DEFAULT_EMOJIS;
        })
    );
  }
  return fetchPromises.get(key);
}

export function ReactButton({ client, post, onReacted, size = "md" }) {
  const { t } = useTranslation();
  const ink = useInk();
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emojis, setEmojis] = useState(() => cachedEmojisFor(client) ?? DEFAULT_EMOJIS);
  const [pending, setPending] = useState(false);
  const [count, setCount] = useState(post?.reactCount ?? 0);
  const [myReact, setMyReact] = useState(post?.myReact ?? null);
  const [error, setError] = useState(null);
  const closeTimer = useRef(null);

  // Refresh local count + the viewer's own reaction when a different post is
  // passed in (e.g. parent refetched after a reaction landed).
  useEffect(() => {
    setCount(post?.reactCount ?? 0);
    setMyReact(post?.myReact ?? null);
  }, [post?.id, post?.reactCount, post?.myReact]);

  useEffect(() => {
    if (!client) return;
    const hit = cachedEmojisFor(client);
    if (hit) {
      setEmojis(hit);
      return;
    }
    let cancelled = false;
    getEmojis(client).then((list) => {
      if (!cancelled) setEmojis(list);
    });
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // One reaction per user. Tapping your current emoji removes it; tapping a
  // different one replaces it (one tap); tapping any when you have none adds it.
  async function react(emoji, name) {
    if (!client || pending) return;
    setOpen(false);
    setSheetOpen(false);
    setPending(true);
    setError(null);

    const clearing = emoji === myReact;
    const prevReact = myReact;
    const prevCount = count;

    // Optimistic update.
    if (clearing) {
      setMyReact(null);
      setCount((c) => Math.max(0, c - 1));
    } else {
      setMyReact(emoji);
      if (!prevReact) setCount((c) => c + 1); // new reactor (replace keeps count)
    }

    try {
      const res = await client.activities.react({
        postId: post.id,
        emoji: clearing ? null : emoji,
        name: clearing ? undefined : name || emoji,
      });
      onReacted?.(res);
    } catch (e) {
      setMyReact(prevReact);
      setCount(prevCount);
      setError(e?.message || t("reacts.failed"));
    } finally {
      setPending(false);
    }
  }

  const iconSize = size === "sm" ? 16 : 20;

  return (
    <View>
      <View className="relative">
        <Pressable
          onPress={() => {
            // Already reacted → a plain tap removes it (one reaction per user).
            // Long-press opens the picker to change it. With no reaction yet,
            // tap opens the inline picker to add one.
            if (myReact) react(myReact);
            else setOpen((o) => !o);
          }}
          onLongPress={() => {
            setOpen(false);
            setSheetOpen(true);
          }}
          disabled={pending}
          hitSlop={8}
          android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
          accessibilityRole="button"
          accessibilityLabel={myReact ? t("post.reactRemove") : t("post.react")}
          accessibilityHint={t("reacts.a11y.longPressHint")}
          accessibilityState={{ disabled: pending, expanded: open }}
          className="flex-row items-center"
        >
          {myReact ? (
            <Text style={{ fontSize: iconSize - 2, lineHeight: iconSize + 2 }}>
              {myReact}
            </Text>
          ) : (
            <Smile size={iconSize} color={ink(0.55)} strokeWidth={1.75} />
          )}
          {/* Count lives in the react-summary row (feed) / ReactsBar (detail),
              not on the button (#79). The button just shows the react icon. */}
        </Pressable>

        {open ? (
          <View
            // Explicit fixed width — RN's absolute layout sometimes clips a
            // flex-row picker behind the relative parent's bounding box,
            // hiding emojis past the right edge. Sizing the box and each
            // cell deterministically dodges the issue.
            style={{
              position: "absolute",
              bottom: "100%",
              start: -4,
              marginBottom: 8,
              flexDirection: "row",
              // +2 for the 1px border on each side.
              width: emojis.length * PICKER_CELL + 2,
              zIndex: 10,
            }}
            className="bg-base-100 border border-base-300"
          >
            {emojis.map(({ emoji, name }) => (
              <Pressable
                key={name}
                onPress={() => react(emoji, name)}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                accessibilityRole="button"
                accessibilityLabel={name}
                accessibilityState={{ selected: emoji === myReact }}
                style={{ width: PICKER_CELL }}
                className="items-center justify-center py-2"
              >
                <Text style={{ fontSize: 22, lineHeight: 26 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      {error ? (
        <Text className="font-ui text-[11px] text-error mt-1">{error}</Text>
      ) : null}

      <Modal
        visible={sheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetOpen(false)}
        statusBarTranslucent
      >
        <View className="flex-1 justify-end">
          <Pressable
            onPress={() => setSheetOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={t("a11y.closeSelf")}
            style={StyleSheet.absoluteFill}
            className="bg-black/40"
          />
          <SafeAreaView edges={["bottom"]} className="bg-base-100">
            <View className=" ">
              <Text accessibilityRole="header" className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/50 px-5 pt-4 pb-3">
                {t("post.react")}
              </Text>
              <View className="flex-row flex-wrap px-3 pb-4">
                {emojis.map(({ emoji, name }) => (
                  <Pressable
                    key={name}
                    onPress={() => react(emoji, name)}
                    android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                    accessibilityRole="button"
                    accessibilityLabel={name}
                    accessibilityState={{ selected: emoji === myReact }}
                    className="items-center w-1/4 py-3"
                  >
                    <Text style={{ fontSize: 32 }}>{emoji}</Text>
                    <Text className="font-ui text-[10px] uppercase tracking-[0.14em] text-base-content/55 mt-1" style={dirStyle(name)}>
                      {name}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </SafeAreaView>
        </View>
      </Modal>

      {pending ? (
        <View
          pointerEvents="none"
          className="absolute"
          style={{ top: -2, start: -2 }}
        >
          <ActivityIndicator size="small" />
        </View>
      ) : null}
    </View>
  );
}
