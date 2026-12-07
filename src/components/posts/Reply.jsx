// Reply — a single reply row.
//
// Renders avatar + author + relative timestamp + body HTML. The author can
// edit (inline textarea) or delete (with confirm). A small react button sits
// at the bottom-left of the row.
//
// Body respects the reader's chosen typography (kowloon-design/components/
// Reply.md) -- was a fixed fontSize={14}/lineHeight={20}, same gap PostBody
// already had fixed for post bodies. Byline (name/timestamp) stays fixed
// chrome on purpose, that part was already correct.

import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Avatar } from "./Avatar.jsx";
import { HtmlContent } from "../HtmlContent.jsx";
import { ReactButton } from "./ReactButton.jsx";
import { ReportSheet } from "./FlagSheet.jsx";
import {
  useContentWarning,
  HiddenPostLine,
  WarningBar,
  WarningChip,
  ContentWarningButton,
  ContentWarningSheet,
  SensitiveCover,
} from "./ContentWarning.jsx";
import { MediaAttachments } from "./PostBody.jsx";
import { useStaffRole } from "../../lib/useIsAdmin.js";
import { contentWarningCategoryLabel } from "@kowloon/client";
import { timeAgo } from "../../lib/time.js";
import { useInk } from "../../lib/useInk.js";
import { useTypography } from "../../lib/TypographyContext.js";

export function Reply({
  reply,
  client,
  currentUserId,
  onUpdated,
  onDeleted,
  showReply = false,
  onReplyPress,
  replyCount = 0,
  childReplies = [],
  childComposer = null,
}) {
  const { t } = useTranslation();
  const ink = useInk();
  const { resolved } = useTypography();
  const actor = reply?.actor || {};
  const html = reply?.body || reply?.source?.content || "";
  const isAuthor = !!currentUserId && reply?.actorId === currentUserId;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(reply?.source?.content || "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  // Content warning: what the reader sees, the author's edit draft, and the
  // staff tool (moderators can add one to someone else's reply).
  const cw = useContentWarning(reply);
  const modLocked = !!reply?.contentWarning?.addedBy;
  const [draftCw, setDraftCw] = useState(reply?.contentWarning || null);
  const [cwSheet, setCwSheet] = useState(null); // "edit" | "staff" | null
  const [cwBusy, setCwBusy] = useState(false);
  const staffRole = useStaffRole();
  const isStaff = !!staffRole && !isAuthor;

  async function applyStaffWarning(nextCw, sensitive) {
    setCwBusy(true);
    setError(null);
    try {
      const res = await client.admin.setContentWarning({
        target: reply.id,
        contentWarning: nextCw,
        sensitive,
      });
      onUpdated?.({ ...reply, contentWarning: res?.contentWarning ?? null, sensitive: !!res?.sensitive });
      setCwSheet(null);
    } catch (e) {
      setError(e?.message || t("post.cw.changeFailedInline"));
    } finally {
      setCwBusy(false);
    }
  }

  async function handleSave() {
    if (!draft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await client.activities.updateReply({
        replyId: reply.id,
        content: draft,
        // A moderator's warning can't be changed by the author; don't send it.
        ...(modLocked ? {} : { contentWarning: draftCw }),
      });
      const updated = res?.result || res?.activity?.object || null;
      onUpdated?.({
        ...reply,
        source: { ...(reply.source || {}), content: draft },
        body: updated?.body || "",
        ...(modLocked ? {} : { contentWarning: draftCw }),
      });
      setEditing(false);
    } catch (e) {
      setError(e?.message || t("post.saveReplyFailed"));
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      t("post.deleteReplyTitle"),
      t("post.cantBeUndone"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: handleDelete },
      ],
      { cancelable: true }
    );
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await client.activities.deleteReply({ replyId: reply.id });
      onDeleted?.(reply.id);
    } catch (e) {
      setError(e?.message || t("post.deleteReplyFailed"));
      setDeleting(false);
    }
  }

  // The collapsed line for a hidden reply names the categories the reader
  // hides, like a post's, but says "Reply hidden".
  const hiddenReplyLabel = () => {
    const prefs = client?.auth?.getUser?.()?.prefs;
    const cats = (reply?.contentWarning?.categories || [])
      .filter((k) => prefs?.contentWarnings?.[k] === "hide")
      .map((k) => contentWarningCategoryLabel(k, t).toLocaleLowerCase())
      .join(", ");
    return t("post.cw.replyHidden", { categories: cats });
  };

  return (
    <View>
      <View className="flex-row py-4  ">
      <View className="shrink-0 me-3">
        <Avatar actor={actor} size={32} baseUrl={client?.http?.baseUrl} />
      </View>
      <View className="flex-1 min-w-0">
        <View className="flex-row items-center mb-1">
          <Text
            className="font-ui text-sm font-bold text-base-content"
            numberOfLines={1}
          >
            {actor?.name || actor?.id || t("post.someone")}
          </Text>
          <Text className="font-ui text-xs text-base-content/45 ms-2" accessibilityLabel={timeAgo(reply?.publishedAt || reply?.createdAt, "long")}>
            {timeAgo(reply?.publishedAt || reply?.createdAt)}
          </Text>
        </View>

        {editing ? (
          <View>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              autoFocus
              placeholder={t("post.editReplyPlaceholder")}
              accessibilityLabel={t("post.editReplyPlaceholder")}
              placeholderTextColor={ink(0.35)}
              className="bg-base-100 border-2 border-base-300 px-3 py-2 font-ui text-sm text-base-content min-h-20"
            />
            <View className="flex-row items-center justify-end mt-2">
              <View className="me-auto">
                <ContentWarningButton value={draftCw} onPress={() => setCwSheet("edit")} size={18} />
              </View>
              <Pressable
                onPress={() => {
                  setEditing(false);
                  setDraftCw(reply?.contentWarning || null);
                  setDraft(reply?.source?.content || "");
                  setError(null);
                }}
                hitSlop={6}
                className="px-3 py-1.5 me-1"
                accessibilityRole="button"
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/60">
                  {t("common.cancel")}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSave}
                disabled={!draft.trim() || saving}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                accessibilityRole="button"
                accessibilityState={{ disabled: !draft.trim() || saving }}
                className={`px-3 py-1.5 bg-primary ${
                  !draft.trim() || saving ? "opacity-40" : ""
                }`}
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
                  {saving ? t("common.saving") : t("common.save")}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : cw.stage === "hidden" ? (
          <HiddenPostLine
            compact
            label={hiddenReplyLabel()}
            onShow={cw.reveal}
          />
        ) : cw.stage === "warned" ? (
          <WarningBar decision={cw.decision} onShow={cw.reveal} noun="reply" />
        ) : html ? (
          <>
          <WarningChip decision={cw.decision} />
          <HtmlContent
            html={html}
            fonts={{
              regular: resolved.regularFamily,
              bold: resolved.boldFamily,
              italic: resolved.italicFamily,
            }}
            fontSize={resolved.fontSize}
            lineHeight={resolved.lineHeight}
          />
          </>
        ) : null}

        {/* Photos (and any other media) attached to the reply. */}
        {!editing && cw.stage === "open" && reply?.attachments?.length ? (
          <SensitiveCover hidden={cw.mediaHidden} onReveal={cw.revealMedia} className="mt-2">
            <MediaAttachments attachments={reply.attachments} />
          </SensitiveCover>
        ) : null}

        {!editing ? (
          <View className="flex-row items-center mt-2">
            {currentUserId ? (
              <View className="me-4">
                <ReactButton client={client} post={reply} size="sm" />
              </View>
            ) : null}
            {showReply && currentUserId ? (
              <Pressable
                onPress={() => onReplyPress?.(reply)}
                hitSlop={6}
                className="me-4"
                accessibilityRole="button"
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/45">
                  {t("post.reply")}
                </Text>
              </Pressable>
            ) : null}
            {showReply && replyCount > 0 ? (
              <Text className="font-ui text-[10px] text-base-content/35 me-4">
                {t("post.threadReplyCount", { count: replyCount })}
              </Text>
            ) : null}
            {isAuthor ? (
              <>
                <Pressable
                  onPress={() => setEditing(true)}
                  hitSlop={6}
                  className="me-4"
                  accessibilityRole="button"
                >
                  <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/45">
                    {t("common.edit")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={confirmDelete}
                  disabled={deleting}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: deleting }}
                >
                  <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-error/70">
                    {deleting ? t("common.deleting") : t("common.delete")}
                  </Text>
                </Pressable>
              </>
            ) : currentUserId ? (
              <Pressable
                onPress={() => setReportOpen(true)}
                hitSlop={6}
                className="me-4"
                accessibilityRole="button"
                accessibilityLabel={t("post.reportReply")}
              >
                <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/45">
                  {t("common.report")}
                </Text>
              </Pressable>
            ) : null}
            {isStaff ? (
              <Pressable onPress={() => setCwSheet("staff")} hitSlop={6} accessibilityRole="button">
                <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/45">
                  {t("post.cw.warningShort")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {error ? (
          <Text className="font-ui text-[11px] text-error mt-1">{error}</Text>
        ) : null}
      </View>
      </View>

      {cwSheet === "edit" ? (
      <ContentWarningSheet
        visible
        value={draftCw}
        locked={modLocked}
        onClose={() => setCwSheet(null)}
        onDone={(next) => {
          setDraftCw(next);
          setCwSheet(null);
        }}
      />
      ) : null}
      {cwSheet === "staff" ? (
      <ContentWarningSheet
        visible
        title={t("post.cw.moderatorTitle")}
        doneLabel={t("common.save")}
        allowRemove={!!reply?.contentWarning}
        busy={cwBusy}
        value={reply?.contentWarning || null}
        sensitive={!!reply?.sensitive}
        onClose={() => setCwSheet(null)}
        onDone={applyStaffWarning}
      />
      ) : null}

      {reportOpen ? (
        <ReportSheet
          visible
          onClose={() => setReportOpen(false)}
          client={client}
          targetId={reply.id}
          noun="reply"
        />
      ) : null}

      {/* Second-level thread — indented, capped at this depth (no reply
          affordance on children). */}
      {childReplies.length > 0 || childComposer ? (
        <View className="ms-11 ps-3 border-s border-base-content/10">
          {childReplies.map((child, i) => (
            <View
              key={child.id}
              className={i < childReplies.length - 1 ? "border-b border-base-300" : ""}
            >
              <Reply
                reply={child}
                client={client}
                currentUserId={currentUserId}
                onUpdated={onUpdated}
                onDeleted={onDeleted}
              />
            </View>
          ))}
          {childComposer}
        </View>
      ) : null}
    </View>
  );
}
