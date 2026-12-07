// ReplyComposer — textarea + send for posting a reply.
//
// Posts via client.activities.reply() with a per-attempt dedupeKey (so a
// network blip retry doesn't create two reply Activities on the server). The
// key is regenerated whenever the text changes.
//
// Photos: a small image button picks up to MAX_PHOTOS images; tap a thumbnail
// to add alt text, X to drop it. They upload (same uploadFile path as the main
// composer) when the reply is sent and go out as the reply's attachments.

import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image as ImageIcon, X } from "lucide-react-native";

import { inheritedContentWarning, contentWarningLabel } from "@kowloon/client";
import { Avatar } from "./Avatar.jsx";
import { ContentWarningButton, ContentWarningSheet } from "./ContentWarning.jsx";
import { useInk } from "../../lib/useInk.js";
import { useTranslation } from "react-i18next";
import { uploadFile } from "../../lib/uploadFile.js";
import { Sheet } from "../ui/Sheet.jsx";

const MAX_PHOTOS = 4;

export function ReplyComposer({
  postId,
  inReplyTo,
  client,
  currentUser,
  canReply,
  onSubmitted,
  autoFocus = false,
  placeholder,
  // The post or reply being answered: a reply starts with its content
  // warning, which the author can change or clear.
  parent = null,
}) {
  const { t } = useTranslation();
  const ink = useInk();
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const dedupeRef = useRef(null);
  const inputRef = useRef(null);
  const inherited = inheritedContentWarning(parent);
  const [cw, setCw] = useState(inherited);
  const [cwOpen, setCwOpen] = useState(false);
  // Picked photos: { uri, name, mimeType, alt, fileId? } (fileId once uploaded,
  // so a retry after a failed send doesn't upload twice).
  const [photos, setPhotos] = useState([]);
  const [altIndex, setAltIndex] = useState(null);
  // The parent loads after the composer mounts on some screens.
  const inheritedKey = JSON.stringify(inherited);
  const [lastInherited, setLastInherited] = useState(inheritedKey);
  if (inheritedKey !== lastInherited) {
    setLastInherited(inheritedKey);
    setCw(inherited);
  }

  // Imperative focus — autoFocus on first render isn't enough on Android,
  // where the input lives off-screen until the parent ScrollView lays out.
  // Delay one tick so layout completes, then focus to raise the keyboard.
  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(t);
  }, [autoFocus]);

  if (!currentUser) return null;

  if (canReply === "@none") {
    return (
      <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/45 py-4">
        {t("composer.repliesClosed")}
      </Text>
    );
  }

  async function pickPhotos() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: "images",
        allowsMultipleSelection: true,
        selectionLimit: Math.max(1, MAX_PHOTOS - photos.length),
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked = result.assets.map((a) => ({
        uri: a.uri,
        name: a.fileName || `image-${Date.now()}.jpg`,
        mimeType: a.mimeType || "image/jpeg",
        alt: "",
      }));
      setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch (e) {
      setError(e?.message || t("composer.couldNotOpenPhotos"));
    }
  }

  // Upload any photos not yet uploaded; returns the attachments to send.
  async function uploadPhotos() {
    const next = [...photos];
    for (let i = 0; i < next.length; i++) {
      if (next[i].fileId) continue;
      const res = await uploadFile(client, {
        uri: next[i].uri,
        name: next[i].name,
        mimeType: next[i].mimeType,
        summary: next[i].alt?.trim() || undefined,
        // Private to the author until the reply links it to the thread's root
        // post (the Reply handler sets parentObject), then it follows that.
        to: currentUser?.id,
        parentObject: postId,
        generateThumbnail: true,
      });
      const fileId = res?.file?.id;
      if (!fileId) throw new Error(t("composer.unknownError"));
      next[i] = { ...next[i], fileId };
      setPhotos([...next]);
    }
    return next.map((p) => ({ fileId: p.fileId, alt: p.alt?.trim() || undefined }));
  }

  async function submit() {
    if (!text.trim() || submitting) return;
    if (!dedupeRef.current || dedupeRef.current.text !== text) {
      const key =
        globalThis.crypto?.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      dedupeRef.current = { key, text };
    }
    setSubmitting(true);
    setError(null);
    let attachments;
    if (photos.length) {
      try {
        attachments = await uploadPhotos();
      } catch (e) {
        setError(t("composer.attachmentUploadFailed", { error: e?.message || t("composer.unknownError") }));
        setSubmitting(false);
        return;
      }
    }
    try {
      const res = await client.activities.reply({
        postId,
        ...(inReplyTo ? { inReplyTo } : {}),
        content: text,
        ...(cw ? { contentWarning: cw } : {}),
        ...(attachments?.length ? { attachments } : {}),
        dedupeKey: dedupeRef.current.key,
      });
      const sentPhotos = photos;
      setText("");
      setPhotos([]);
      dedupeRef.current = null;
      const sentCw = cw;
      setCw(inheritedContentWarning(parent));
      onSubmitted?.({
        duplicated: !!res?.duplicated,
        result: res,
        content: text,
        contentWarning: sentCw,
        inReplyTo,
        // Local copies so the optimistic reply shows its photos right away.
        attachments: sentPhotos.map((p) => ({
          url: p.uri,
          mediaType: p.mimeType,
          alt: p.alt || "",
        })),
      });
    } catch (e) {
      setError(e?.message || t("composer.replyFailedMessage"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View className="flex-row pt-4">
      <View className="shrink-0 me-3">
        <Avatar actor={currentUser} size={32} baseUrl={client?.http?.baseUrl} />
      </View>
      <View className="flex-1 min-w-0">
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={placeholder ?? t("composer.replyPlaceholder")}
          accessibilityLabel={placeholder ?? t("composer.replyPlaceholder")}
          placeholderTextColor={ink(0.35)}
          className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-[15px] text-base-content min-h-20"
        />
        {photos.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
            {photos.map((p, i) => (
              <View key={`${p.uri}-${i}`} className="me-2">
                <Pressable
                  onPress={() => setAltIndex(i)}
                  accessibilityRole="button"
                  accessibilityLabel={t("composer.altText")}
                  className="bg-base-200"
                >
                  <Image source={{ uri: p.uri }} style={{ width: 72, height: 72 }} resizeMode="cover" />
                  {!p.alt?.trim() ? (
                    <View className="absolute bottom-0.5 start-0.5 bg-black/55 px-1 py-0.5">
                      <Text className="font-ui text-[8px] tracking-wider text-white">
                        {t("composer.altMissing")}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                <Pressable
                  onPress={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  hitSlop={8}
                  className="absolute top-0.5 end-0.5 w-5 h-5 bg-black/60 items-center justify-center"
                  accessibilityRole="button"
                  accessibilityLabel={t("composer.a11y.removeAttachment")}
                >
                  <X size={12} color="#FFFFFF" strokeWidth={2.5} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}
        <View className="flex-row items-center justify-end mt-2">
          <View className="flex-row items-center me-auto flex-1 min-w-0">
            {photos.length < MAX_PHOTOS ? (
              <Pressable
                onPress={pickPhotos}
                disabled={submitting}
                hitSlop={8}
                className="me-3"
                accessibilityRole="button"
                accessibilityLabel={t("composer.addPhoto")}
              >
                <ImageIcon size={18} color={ink(0.55)} strokeWidth={1.75} />
              </Pressable>
            ) : null}
            <ContentWarningButton value={cw} onPress={() => setCwOpen(true)} size={18} />
            {cw ? (
              <Text className="font-ui text-xs text-base-content/55 shrink" numberOfLines={1}>
                {contentWarningLabel({ contentWarning: cw }, t)}
              </Text>
            ) : null}
          </View>
          {error ? (
            <Text className="font-ui text-[11px] text-error me-3 flex-1">
              {error}
            </Text>
          ) : null}
          <Pressable
            onPress={submit}
            disabled={!text.trim() || submitting}
            accessibilityRole="button"
            accessibilityState={{ disabled: !text.trim() || submitting, busy: submitting }}
            android_ripple={{ color: "rgba(0,0,0,0.08)" }}
            className={`px-4 py-2 bg-primary ${
              !text.trim() || submitting ? "opacity-40" : ""
            }`}
          >
            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
              {submitting ? t("composer.replying") : t("post.reply")}
            </Text>
          </Pressable>
        </View>
      </View>
      <Sheet
        visible={altIndex !== null}
        onClose={() => setAltIndex(null)}
        title={t("composer.altText")}
        footer={{ onConfirm: () => setAltIndex(null), confirmLabel: t("common.done") }}
      >
        {altIndex !== null && photos[altIndex] ? (
          <View className="px-5 pb-4">
            <TextInput
              value={photos[altIndex].alt}
              onChangeText={(v) =>
                setPhotos((prev) => prev.map((p, j) => (j === altIndex ? { ...p, alt: v } : p)))
              }
              placeholder={t("composer.altPlaceholder")}
              accessibilityLabel={t("composer.altText")}
              placeholderTextColor={ink(0.35)}
              multiline
              autoFocus
              style={{ minHeight: 64 }}
              className="bg-field border border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
            />
          </View>
        ) : null}
      </Sheet>
      {cwOpen ? (
        <ContentWarningSheet
          visible
          value={cw}
          onClose={() => setCwOpen(false)}
          onDone={(next) => {
            setCw(next);
            setCwOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
