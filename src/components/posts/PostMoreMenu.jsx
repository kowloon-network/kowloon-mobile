// Ellipsis (more options) menu for a post — rendered as a positional Modal
// anchored below-right of the trigger, using the same measureInWindow pattern
// as FeedViewSelector and PostTypeDropdown.
//
// No statusBarTranslucent: measureInWindow returns y below the status bar,
// and statusBarTranslucent would shift the Modal origin to the physical top,
// causing an upward offset equal to the status bar height on Android.

import { useRef, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { openExternalUrl } from "../../lib/parseKowloonUrl.js";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  Ban,
  BellOff,
  Compass,
  Copy,
  ExternalLink,
  Flag,
  MoreHorizontal,
  Pencil,
  Trash2,
  TriangleAlert,
} from "lucide-react-native";
// expo-clipboard requires a native module. Guard against builds where the
// correct SDK-matched version wasn't included at native compile time.
let Clipboard;
try {
  Clipboard = require("expo-clipboard");
} catch {
  Clipboard = { setStringAsync: async () => {} };
}
import { FlagSheet } from "./FlagSheet.jsx";
import { AddToDiscoveryModal } from "../discover/AddToDiscoveryModal.jsx";
import { useInk } from "../../lib/useInk.js";
import { useIsStaff } from "../../lib/useIsAdmin.js";
import { requestFeedRefresh } from "../../lib/feedRefreshSignal.js";
import { afterModalCloses } from "../../lib/afterModalCloses.js";
import { ContentWarningSheet } from "./ContentWarning.jsx";
import { dropdownLeft, physicalLeft } from "../../lib/direction.js";

const DROPDOWN_WIDTH = 210;
const ICON_SIZE = 15;
const STROKE = 1.75;
const COLOR_DANGER = "#CC272E";

function postUrl(client, post) {
  if (post?.url) return post.url;
  const base = client?.http?.baseUrl;
  const id = post?.id;
  if (!base || !id) return null;
  return `${base.replace(/\/$/, "")}/posts/${encodeURIComponent(id)}`;
}

export function PostMoreMenu({ post, client, currentUser, onDeleted }) {
  const { t } = useTranslation();
  const router = useRouter();
  const ink = useInk();
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });

  const shareUrl = postUrl(client, post);
  const authorId = post?.actor?.id || post?.actorId;
  const isOwner =
    !!currentUser?.id &&
    (currentUser.id === authorId || currentUser.id === post?.actorId);
  const isSelf = !!currentUser?.id && currentUser.id === authorId;
  const [flagOpen, setFlagOpen] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const isAdmin = useIsStaff(); // admins and moderators can feature on Discover
  // Staff: put a content warning on someone else's post (the author uses Edit).
  const [cwOpen, setCwOpen] = useState(false);
  const [cwBusy, setCwBusy] = useState(false);

  async function saveStaffWarning(contentWarning, sensitive) {
    setCwBusy(true);
    try {
      await client.admin.setContentWarning({ target: post.id, contentWarning, sensitive });
      setCwOpen(false);
      requestFeedRefresh();
      Alert.alert(
        contentWarning || sensitive ? t("post.cw.saved") : t("post.cw.removed"),
        t("post.cw.authorTold")
      );
    } catch (e) {
      Alert.alert(t("post.cw.changeFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setCwBusy(false);
    }
  }

  function openMenu() {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      // End-align the dropdown under the trigger; clamp so it doesn't clip the far edge.
      const left = dropdownLeft({ x, w, width: DROPDOWN_WIDTH });
      setDropPos({ top: y + h + 4, left });
      setOpen(true);
    });
  }

  function close() {
    setOpen(false);
  }

  // --- Action handlers -------------------------------------------------------

  function handleEdit() {
    close();
    router.push(`/post/${encodeURIComponent(String(post.id))}/edit`);
  }

  function handleDelete() {
    close();
    Alert.alert(
      t("post.deleteTitle"),
      t("post.cantBeUndone"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.activities.deletePost({ postId: post.id });
              onDeleted?.();
            } catch (e) {
              Alert.alert(t("post.deleteFailedTitle"), e?.message || t("post.pleaseTryAgain"));
            }
          },
        },
      ],
      { cancelable: true }
    );
  }

  function handleFlag() {
    close();
    afterModalCloses(() => setFlagOpen(true));
  }

  async function submitFlag(reason) {
    setFlagOpen(false);
    try {
      await client.activities.flag({ targetId: post.id, reason });
      Alert.alert(t("post.reportedTitle"), t("post.reportedMessage"));
    } catch (e) {
      Alert.alert(t("post.reportFailed"), e?.message || t("post.pleaseTryAgain"));
    }
  }

  function handleBlock() {
    close();
    const name = post?.actor?.name || authorId || t("post.thisUser");
    Alert.alert(
      t("post.blockTitle", { name }),
      t("post.blockMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.block"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.activities.block({ userId: authorId });
              // Say it worked and take their posts off screen (2026-11-29
              // audit: nothing happened visibly, so people tapped again).
              requestFeedRefresh();
              onDeleted?.();
              Alert.alert(t("post.blockedTitle"), t("post.blockedMessage", { name }));
            } catch (e) {
              Alert.alert(t("post.blockFailed"), e?.message || t("post.pleaseTryAgain"));
            }
          },
        },
      ],
      { cancelable: true }
    );
  }

  function handleMute() {
    close();
    const name = post?.actor?.name || authorId || t("post.thisUser");
    Alert.alert(
      t("post.muteTitle", { name }),
      t("post.muteMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.mute"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.activities.mute({ userId: authorId });
              requestFeedRefresh();
              onDeleted?.();
              Alert.alert(t("post.mutedTitle"), t("post.mutedMessage", { name }));
            } catch (e) {
              Alert.alert(t("post.muteFailed"), e?.message || t("post.pleaseTryAgain"));
            }
          },
        },
      ],
      { cancelable: true }
    );
  }

  async function handleCopyLink() {
    close();
    if (!shareUrl) return;
    try {
      await Clipboard.setStringAsync(shareUrl);
    } catch {
      // silently ignore — rare failure on clipboard unavailable
    }
  }

  // React Native can't select text across separate paragraphs, so "select the
  // whole post" is impossible in the rendered body (#59). Offer a one-tap copy
  // of the full text instead. Prefer the Markdown source; fall back to stripping
  // the rendered HTML.
  async function handleCopyText() {
    close();
    const raw = post?.source?.content || post?.textPreview || post?.body || "";
    const text = String(raw)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>\s*<p[^>]*>/gi, "\n\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .trim();
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
    } catch {
      // clipboard unavailable — ignore
    }
  }

  async function handleOpenBrowser() {
    close();
    if (!shareUrl) return;
    try {
      await openExternalUrl(shareUrl);
    } catch {
      // silently ignore unsupported or malformed URL
    }
  }

  // --- Build item list -------------------------------------------------------

  const items = [];

  if (isOwner) {
    items.push({ key: "edit", Icon: Pencil, label: t("common.edit"), onPress: handleEdit });
    items.push({
      key: "delete",
      Icon: Trash2,
      label: t("common.delete"),
      danger: true,
      onPress: handleDelete,
    });
  }

  if (currentUser) {
    if (items.length > 0) items.push({ key: "sep1", sep: true });
    items.push({ key: "flag", Icon: Flag, label: t("common.report"), onPress: handleFlag });
    // Don't offer block/mute on your own posts.
    if (!isSelf && authorId) {
      items.push({
        key: "block",
        Icon: Ban,
        label: t("post.blockAuthor"),
        onPress: handleBlock,
      });
      items.push({
        key: "mute",
        Icon: BellOff,
        label: t("post.muteAuthor"),
        onPress: handleMute,
      });
    }
  }

  if (post?.source?.content || post?.body || post?.textPreview) {
    const hasContent = items.some((i) => !i.sep);
    if (hasContent) items.push({ key: "septext", sep: true });
    items.push({ key: "copytext", Icon: Copy, label: t("post.copyText"), onPress: handleCopyText });
  }

  if (shareUrl) {
    const hasContent = items.some((i) => !i.sep);
    if (hasContent) items.push({ key: "sep2", sep: true });
    items.push({ key: "copy", Icon: Copy, label: t("post.copyLink"), onPress: handleCopyLink });
    items.push({
      key: "browser",
      Icon: ExternalLink,
      label: t("post.openInBrowser"),
      onPress: handleOpenBrowser,
    });
  }

  if (isAdmin && post?.id) {
    if (items.length > 0) items.push({ key: "sepdiscover", sep: true });
    items.push({
      key: "discover",
      Icon: Compass,
      label: t("post.addToDiscovery"),
      onPress: () => {
        close();
        afterModalCloses(() => setDiscoveryOpen(true));
      },
    });
    if (!isOwner) {
      items.push({
        key: "contentwarning",
        Icon: TriangleAlert,
        label: post?.contentWarning || post?.sensitive ? t("post.cw.change") : t("post.cw.add"),
        onPress: () => {
          close();
          afterModalCloses(() => setCwOpen(true));
        },
      });
    }
  }

  // Nothing to show — don't render the trigger.
  if (!items.some((i) => !i.sep)) return null;

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={openMenu}
        hitSlop={8}
        android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
        accessibilityRole="button"
        accessibilityLabel={t("post.moreActions")}
        accessibilityState={{ expanded: open }}
      >
        <MoreHorizontal size={20} color={ink(0.45)} strokeWidth={STROKE} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={close}
      >
        {/* Transparent full-screen backdrop — tap anywhere outside to close */}
        {/* accessible={false}: an accessible backdrop would swallow the menu
            items for screen readers (iOS groups children of accessible views). */}
        <Pressable className="flex-1" onPress={close} accessible={false}>
          <Pressable
            onPress={() => {}}
            accessible={false}
            style={{
              position: "absolute",
              top: dropPos.top,
              ...physicalLeft(dropPos.left),
              width: DROPDOWN_WIDTH,
            }}
            className="bg-base-100 border border-base-300"
            accessibilityRole="menu"
          >
            {items.map((item) =>
              item.sep ? (
                <View key={item.key} className="h-px bg-base-200 mx-3" />
              ) : (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  accessibilityRole="menuitem"
                  className="flex-row items-center px-4 py-3"
                >
                  <item.Icon
                    size={ICON_SIZE}
                    color={item.danger ? COLOR_DANGER : ink(0.85)}
                    strokeWidth={STROKE}
                  />
                  <Text
                    className={`font-ui text-sm ms-3 ${
                      item.danger ? "text-error" : "text-base-content"
                    }`}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              )
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <FlagSheet
        visible={flagOpen}
        onClose={() => setFlagOpen(false)}
        onSubmit={submitFlag}
        client={client}
      />

      {cwOpen ? (
        <ContentWarningSheet
          visible
          title={t("post.cw.moderatorTitle")}
          doneLabel={t("common.save")}
          value={post?.contentWarning || null}
          sensitive={!!post?.sensitive}
          showSensitive={
            !!(post?.featuredImage || post?.image) ||
            (Array.isArray(post?.attachments) && post.attachments.length > 0)
          }
          allowRemove={!!(post?.contentWarning || post?.sensitive)}
          busy={cwBusy}
          onClose={() => setCwOpen(false)}
          onDone={saveStaffWarning}
        />
      ) : null}

      {isAdmin && (
        <AddToDiscoveryModal
          item={post}
          refType="Post"
          visible={discoveryOpen}
          onClose={() => setDiscoveryOpen(false)}
        />
      )}
    </>
  );
}
