// Post detail — the reading surface with reactions + replies.
//
// Fetches the post and its replies, applies the user's reading typography to
// the body, and exposes the React + Reply actions inline.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Avatar } from "../../../src/components/posts/Avatar.jsx";
import { AppHeader } from "../../../src/components/nav/AppHeader.jsx";
import { Button } from "../../../src/components/ui/Button.jsx";
import { Eyebrow } from "../../../src/components/ui/Heading.jsx";
import { PostActionBar } from "../../../src/components/posts/PostActionBar.jsx";
import { PostBody } from "../../../src/components/posts/PostBody.jsx";
import {
  useContentWarning,
  WarningBar,
  WarningChip,
} from "../../../src/components/posts/ContentWarning.jsx";
import { ReactsBar } from "../../../src/components/posts/ReactsBar.jsx";
import { Reply } from "../../../src/components/posts/Reply.jsx";
import { ReplyComposer } from "../../../src/components/posts/ReplyComposer.jsx";
import { MorePostsByAuthor } from "../../../src/components/posts/MorePostsByAuthor.jsx";
import { useActiveClient } from "../../../src/lib/useActiveClient.js";
import { useKeyboardInset } from "../../../src/lib/useKeyboardInset.js";
import { useTypography } from "../../../src/lib/TypographyContext.js";
import { timeAgo } from "../../../src/lib/time.js";
import { dirStyle } from "../../../src/lib/textDirection.js";
import { loadErrorMessage } from "../../../src/lib/notFound.js";
import { consumePostEdited } from "../../../src/lib/postEditedSignal.js";
import { usePullRefresh } from "../../../src/lib/usePullRefresh.js";
// Same accent palette as the feed card — keep these in sync.
const TYPE_BAR = {
  Note: "bg-post-note",
  Article: "bg-post-article",
  Media: "bg-post-media",
  Link: "bg-post-link",
  Event: "bg-post-event",
};
const TYPE_ACCENT = {
  Note: "text-post-note",
  Article: "text-post-article",
  Media: "text-post-media",
  Link: "text-post-link",
  Event: "text-post-event",
};

// Chronological sort key — the flat reply objects carry both createdAt and
// publishedAt; prefer createdAt (write order) and fall back to publishedAt.
function replyTime(r) {
  return new Date(r?.createdAt || r?.publishedAt || 0).getTime();
}

// Build the shallow (2-level, Facebook-style) reply tree from the flat list the
// server returns. FIRST-LEVEL replies have `parent === rootId` (the post).
// SECOND-LEVEL replies have `parent === <a first-level reply id>`. Each level is
// sorted oldest-first. Depth is capped at 2 by the server, so we never recurse.
function buildReplyTree(replies, rootId) {
  const childrenByParent = new Map();
  const firstLevel = [];
  for (const r of replies || []) {
    // A reply whose parent is another reply (not the root post) is second-level.
    if (r?.parent && r.parent !== rootId) {
      const arr = childrenByParent.get(r.parent) || [];
      arr.push(r);
      childrenByParent.set(r.parent, arr);
    } else {
      firstLevel.push(r);
    }
  }
  firstLevel.sort((a, b) => replyTime(a) - replyTime(b));
  return firstLevel.map((r) => ({
    ...r,
    children: (childrenByParent.get(r.id) || []).sort(
      (a, b) => replyTime(a) - replyTime(b)
    ),
  }));
}

export default function PostDetail() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, focusReply } = useLocalSearchParams();
  // `focusReply=1` is appended by PostActionBar when the user taps Reply
  // from a feed card — auto-focuses the composer and pops the keyboard once
  // the post loads.
  const shouldFocusReply = focusReply === "1" || focusReply === "true";
  const client = useActiveClient();
  const { resolved } = useTypography();

  const [post, setPost] = useState(null);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  // Which first-level reply currently has its inline threaded composer open
  // (only one at a time). null = none.
  const [openReplyId, setOpenReplyId] = useState(null);
  const currentUser = client?.auth?.getUser?.() || null;

  const scrollRef = useRef(null);
  const { keyboardInset } = useKeyboardInset();

  // When the keyboard opens, slide the composer (at the bottom of the scroll
  // view) into view. Keep a small breathing margin above the keyboard.
  useEffect(() => {
    if (keyboardInset > 0 && scrollRef.current) {
      // setTimeout lets the contentContainer's padding update before we ask
      // the scroll view for its new max offset.
      const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
      return () => clearTimeout(t);
    }
  }, [keyboardInset]);

  // quiet: reload in place (pull-to-refresh, back from editing) without
  // collapsing the screen to a spinner.
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!client || !id) return;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const [postRes, repliesRes] = await Promise.all([
        client.feeds.getPost({ postId: String(id) }),
        client.feeds.getReplies({ postId: String(id) }).catch(() => null),
      ]);
      const doc = postRes?.post || postRes?.object || postRes;
      setPost(doc);
      setReplies(repliesRes?.orderedItems || repliesRes?.items || []);
    } catch (e) {
      setError(loadErrorMessage(e, t, { id: String(id), defaultKind: "post", fallback: t("post.loadFailed") }));
    } finally {
      setLoading(false);
    }
  }, [client, id, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Back from the edit screen: show the saved version.
  useFocusEffect(
    useCallback(() => {
      if (consumePostEdited(id)) load({ quiet: true });
    }, [id, load])
  );

  const reloadQuiet = useCallback(() => load({ quiet: true }), [load]);
  const { refreshing, onRefresh } = usePullRefresh(reloadQuiet);

  // Refresh just the replies list, WITHOUT toggling the top-level `loading`
  // state — a full load() collapses the screen to a spinner and resets scroll
  // to the top. Used after posting a reply so we can land on the new reply.
  // Reconcile with the server WITHOUT dropping a just-posted reply that the read
  // path hasn't caught up to yet — a full replace made new replies vanish until
  // you left and re-entered (#66). Keep any still-pending optimistic replies the
  // server list doesn't yet contain (matched by author + content).
  const reconcileReplies = useCallback(async () => {
    if (!client || !id) return;
    try {
      const res = await client.feeds.getReplies({ postId: String(id) });
      const server = res?.orderedItems || res?.items || [];
      // Dedupe on the RAW source.content (identical on the optimistic copy and
      // the server copy). The old code compared the server's rendered HTML body
      // against the optimistic raw text, so they never matched and the reply
      // showed twice until you left the screen (#66). Fall back to stripped body.
      const contentOf = (r) => {
        const raw = r?.source?.content;
        if (typeof raw === "string" && raw.length) return raw.trim();
        return String(r?.body || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      };
      setReplies((prev) => {
        const seen = new Set(server.map((r) => `${r.actorId}|${contentOf(r)}`));
        const stillPending = prev.filter(
          (r) => r.__optimistic && !seen.has(`${r.actorId}|${contentOf(r)}`)
        );
        return [...server, ...stillPending];
      });
    } catch {
      // keep the existing replies on a transient error
    }
  }, [client, id]);

  // The root id every reply's `parent`/`target` points at. Prefer the post's own
  // canonical id; fall back to the route param before the post has loaded.
  const postRootId = post?.id || String(id);
  const replyTree = useMemo(
    () => buildReplyTree(replies, postRootId),
    [replies, postRootId]
  );

  // The reduced author shape the composer/optimistic reply need.
  const composerUser = currentUser
    ? {
        id: currentUser.id,
        name: currentUser.profile?.name,
        icon: currentUser.profile?.icon,
      }
    : null;

  const updateReplyInList = useCallback(
    (next) =>
      setReplies((arr) => arr.map((r) => (r.id === next.id ? next : r))),
    []
  );
  const removeReplyFromList = useCallback(
    (rid) => setReplies((arr) => arr.filter((r) => r.id !== rid)),
    []
  );

  // Optimistically insert a just-posted reply so it appears instantly, then
  // reconcile with the server (the read path lags the write — see #66). `parent`
  // is the post id for a top-level reply, or the first-level reply id for a
  // threaded one; `target` is always the root post so it slots into the tree.
  const insertOptimisticReply = useCallback(
    ({ content, parent, contentWarning, attachments }) => {
      const now = new Date().toISOString();
      const optimistic = {
        ...(contentWarning ? { contentWarning } : {}),
        ...(attachments?.length ? { attachments } : {}),
        id: `pending-${Date.now()}`,
        __optimistic: true,
        actorId: currentUser?.id,
        actor: {
          id: currentUser?.id,
          name: currentUser?.profile?.name,
          icon: currentUser?.profile?.icon,
        },
        source: { content },
        body: "",
        parent,
        target: postRootId,
        createdAt: now,
        publishedAt: now,
      };
      setReplies((arr) => [...arr, optimistic]);
      setTimeout(
        () => scrollRef.current?.scrollToEnd({ animated: true }),
        120
      );
      setTimeout(() => reconcileReplies(), 800);
      setTimeout(() => reconcileReplies(), 2500);
    },
    [currentUser, postRootId, reconcileReplies]
  );

  // Content warning. Opening the post is a deliberate choice, so a post the
  // reader chose to hide shows its warning here rather than a hidden line.
  const cw = useContentWarning(post);
  const cwCovered = cw.stage !== "open";

  const actor = post?.actor || {};
  const type = post?.type || "Note";
  const typeBar = TYPE_BAR[type] || TYPE_BAR.Note;
  const typeAccent = TYPE_ACCENT[type] || TYPE_ACCENT.Note;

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
    <SafeAreaView
      className="flex-1 bg-base-100"
      edges={keyboardInset > 0 ? ["left", "right"] : ["left", "right", "bottom"]}
    >
      <AppHeader back title={t("post.screenTitle")} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 48 + keyboardInset }}
        keyboardShouldPersistTaps="handled"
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
            <Button label={t("common.back")} variant="ghost" onPress={() => router.back()} />
          </View>
        ) : post ? (
          <>
            {/* Type accent bar */}
            <View className={`h-[3px] ${typeBar}`} />

            {/* Header */}
            <View className="px-5 pt-4">
              <View className="flex-row items-center justify-between mb-3">
                <Eyebrow className={typeAccent}>{t(`postTypes.${type}`, { defaultValue: type })}</Eyebrow>
                <Text className="font-ui text-xs text-base-content/50" accessibilityLabel={timeAgo(post.publishedAt || post.createdAt, "long")}>
                  {timeAgo(post.publishedAt || post.createdAt)}
                </Text>
              </View>

              <Pressable
                onPress={() => {
                  if (actor.id)
                    router.push(`/user/${encodeURIComponent(actor.id)}`);
                }}
                android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                accessibilityRole="link"
                accessibilityLabel={t("post.a11y.openProfile", { name: actor.name || actor.id })}
                className="flex-row items-center mb-5"
              >
                <Avatar actor={actor} size={40} baseUrl={client?.http?.baseUrl} />
                <View className="ms-3 flex-1">
                  <Text
                    className="font-ui text-sm font-bold text-base-content"
                    numberOfLines={1}
                    style={dirStyle(actor.name || actor.id)}
                  >
                    {actor.name || actor.id}
                  </Text>
                  <Text
                    className="font-ui text-xs text-base-content/55"
                    numberOfLines={1}
                  >
                    {actor.id}
                  </Text>
                </View>
              </Pressable>

            </View>

            {/* Body — typography-aware padding for the column width */}
            <View style={{ paddingHorizontal: resolved.paddingHorizontal }}>
              {cwCovered ? (
                <WarningBar decision={cw.decision} onShow={() => { cw.reveal(); if (cw.stage === "hidden") cw.reveal(); }} />
              ) : (
                <>
                  <WarningChip decision={cw.decision} />
                  <PostBody
                    post={post}
                    typography={typography}
                    mediaHidden={cw.mediaHidden}
                    onRevealMedia={cw.revealMedia}
                  />
                </>
              )}
            </View>

            {/* Reactions summary — tap any emoji to see who reacted (#63) */}
            <ReactsBar reactCounts={post.reactCounts} postId={post.id} />

            {/* Action bar — reply / react / repost / share / bookmark / more */}
            <View className="px-5 pt-5">
              <View className="  pt-4">
                <PostActionBar
                  post={post}
                  client={client}
                  currentUser={currentUser}
                  onReply={() => {
                    scrollRef.current?.scrollToEnd({ animated: true });
                  }}
                  onReacted={load}
                  onDeleted={() => router.back()}
                />
              </View>
            </View>

            {/* Replies — a shallow 2-level thread (Facebook-style). */}
            <View className="px-5 pt-2">
              {replyTree.length > 0
                ? replyTree.map((reply, i) => (
                    <View
                      key={reply.id}
                      className={i < replyTree.length - 1 ? "border-b border-base-300" : ""}
                    >
                    <Reply
                      reply={reply}
                      client={client}
                      currentUserId={currentUser?.id}
                      onUpdated={updateReplyInList}
                      onDeleted={removeReplyFromList}
                      showReply={!!currentUser && post.canReply !== "@none"}
                      replyCount={reply.replyCount || reply.children.length}
                      onReplyPress={() =>
                        setOpenReplyId((cur) =>
                          cur === reply.id ? null : reply.id
                        )
                      }
                      childReplies={reply.children}
                      childComposer={
                        openReplyId === reply.id ? (
                          <ReplyComposer
                            postId={String(id)}
                            inReplyTo={reply.id}
                            client={client}
                            currentUser={composerUser}
                            canReply={post.canReply}
                            autoFocus
                            placeholder={t("post.threadReplyPlaceholder", {
                              name: reply.actor?.name || t("post.thisReply"),
                            })}
                            parent={reply.contentWarning ? reply : post}
                            onSubmitted={({ duplicated, content, contentWarning, attachments }) => {
                              setOpenReplyId(null);
                              if (duplicated) return;
                              insertOptimisticReply({
                                content,
                                contentWarning,
                                attachments,
                                parent: reply.id,
                              });
                            }}
                          />
                        ) : null
                      }
                    />
                    </View>
                  ))
                : (
                  <Text className="font-ui text-sm text-base-content/40 py-4">
                    {t("post.noRepliesBeFirst")}
                  </Text>
                )}

              <ReplyComposer
                postId={String(id)}
                client={client}
                currentUser={composerUser}
                canReply={post.canReply}
                autoFocus={shouldFocusReply && !loading && !!post}
                parent={post}
                onSubmitted={({ duplicated, content, contentWarning, attachments }) => {
                  if (duplicated) return;
                  // Top-level reply — parent is the post itself.
                  insertOptimisticReply({ content, contentWarning, attachments, parent: postRootId });
                }}
              />
            </View>

            <MorePostsByAuthor post={post} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
