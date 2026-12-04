// AdminBookmarkForm — create/edit a server-owned bookmark or folder.
//
// Visibility is Public/Server only (no circle scoping — this is a
// server-owned bookmark, same restriction as AdminGroupForm). Folder
// nesting is capped at one level: a Folder can't have a parentFolder, so
// the folder picker only appears for type === "Bookmark".

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SegmentedControl } from "../ui/SegmentedControl.jsx";
import { BottomSheetPicker } from "../ui/BottomSheetPicker.jsx";
import { useKeyboardInset } from "../../lib/useKeyboardInset.js";
import { useInk } from "../../lib/useInk.js";

const VISIBILITY_OPTIONS = [
  { value: "public", labelKey: "visibility.Public" },
  { value: "server", labelKey: "visibility.Server" },
];

const TYPE_OPTIONS = [
  { value: "Bookmark", labelKey: "adminContent.bookmarks.typeBookmark" },
  { value: "Folder", labelKey: "adminContent.folder" },
];

function FieldLabel({ children }) {
  return (
    <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
      {children}
    </Text>
  );
}

export function AdminBookmarkForm({
  mode = "create",
  initialValues = {},
  serverDomain,
  folders = [],
  client,
  submitting = false,
  error = null,
  onSubmit,
  onCancel,
}) {
  const { keyboardInset } = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const ink = useInk();
  const { t } = useTranslation();

  const [title, setTitle] = useState(initialValues.title || "");
  const [summary, setSummary] = useState(initialValues.summary || "");
  const [type, setType] = useState(initialValues.type || "Bookmark");
  const [href, setHref] = useState(initialValues.href || "");
  const [parentFolder, setParentFolder] = useState(initialValues.parentFolder || null);
  const [visibility, setVisibility] = useState(
    initialValues.to && initialValues.to !== "@public" ? "server" : "public"
  );
  const [fetchingPreview, setFetchingPreview] = useState(false);
  // URL already auto-filled from, so a re-fetch (as the user keeps typing)
  // never re-injects title/summary the user has since edited or cleared.
  const autoFilledHrefRef = useRef(null);

  // Live link preview — debounced as the URL is typed/pasted, matching the
  // Link-type post composer's autofill (app/compose.js). Fills title/summary
  // once per URL, only into fields that are still empty.
  useEffect(() => {
    if (type !== "Bookmark" || !href.trim() || !client) return;
    const url = href.trim();
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        new URL(url);
      } catch {
        return;
      }
      setFetchingPreview(true);
      try {
        const meta = await client.feeds.getLinkPreview({ url });
        if (cancelled) return;
        if (meta && autoFilledHrefRef.current !== url) {
          autoFilledHrefRef.current = url;
          if (meta.title && !title) setTitle(meta.title);
          if (meta.summary && !summary) setSummary(meta.summary);
        }
      } catch {
        /* non-fatal — preview is enhancement-only */
      } finally {
        if (!cancelled) setFetchingPreview(false);
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [href, type, client]);

  const folderOptions = [
    { value: null, label: t("adminContent.noneTopLevel") },
    ...folders.map((f) => ({ value: f.id, label: f.title })),
  ];

  function handleSave() {
    if (submitting) return;
    const to = visibility === "server" && serverDomain ? `@${serverDomain}` : "@public";
    onSubmit?.({
      title: title.trim(),
      summary: summary.trim(),
      type,
      href: type === "Bookmark" ? href.trim() : undefined,
      // null = top level (undefined was dropped, so a bookmark could never
      // be moved out of a folder -- 2026-11-29 audit).
      parentFolder: type === "Bookmark" ? parentFolder || null : undefined,
      to,
    });
  }

  const canSave =
    !!title.trim() && (type === "Folder" || !!href.trim()) && !submitting;

  return (
    <View className="flex-1">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 20 + keyboardInset }}
      >
        {type === "Bookmark" ? (
          <View className="mb-5">
            <FieldLabel>
              {fetchingPreview ? t("adminContent.field.urlFetching") : t("adminContent.field.url")}
            </FieldLabel>
            <TextInput
              value={href}
              onChangeText={setHref}
              placeholder={t("adminContent.placeholder.url")}
              accessibilityLabel={t("adminContent.field.url")}
              placeholderTextColor={ink(0.35)}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
            />
          </View>
        ) : null}

        <View className="mb-5">
          <FieldLabel>{t("adminContent.field.type")}</FieldLabel>
          <SegmentedControl
            options={TYPE_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
            value={type}
            onChange={setType}
          />
        </View>

        <View className="mb-5">
          <FieldLabel>{t("adminContent.field.title")}</FieldLabel>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t("adminContent.placeholder.bookmarkTitle")}
            accessibilityLabel={t("adminContent.field.title")}
            placeholderTextColor={ink(0.35)}
            className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
          />
        </View>

        {type === "Bookmark" ? (
          <>
            <View className="mb-5">
              <FieldLabel>{t("adminContent.field.summary")}</FieldLabel>
              <TextInput
                value={summary}
                onChangeText={setSummary}
                multiline
                placeholder={t("adminContent.placeholder.optionalSummary")}
                accessibilityLabel={t("adminContent.field.summary")}
                placeholderTextColor={ink(0.35)}
                className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content min-h-16"
              />
            </View>

            <View className="mb-5">
              <FieldLabel>{t("adminContent.folder")}</FieldLabel>
              <BottomSheetPicker
                label={t("adminContent.folder")}
                value={parentFolder}
                options={folderOptions}
                onChange={setParentFolder}
                title={t("adminContent.field.placeInFolder")}
              />
            </View>
          </>
        ) : null}

        <View>
          <FieldLabel>{t("adminContent.field.visibility")}</FieldLabel>
          <SegmentedControl
            options={VISIBILITY_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
            value={visibility}
            onChange={setVisibility}
          />
        </View>

        {error ? (
          <Text className="font-ui text-xs text-error mt-4">{error}</Text>
        ) : null}
      </ScrollView>

      <View
        className="flex-row items-center justify-end px-5 pt-3 border-t border-base-200"
        style={{ paddingBottom: (keyboardInset > 0 ? 0 : insets.bottom) + 12 }}
      >
        <Pressable
          onPress={onCancel}
          hitSlop={6}
          accessibilityRole="button"
          className="px-4 py-2.5 me-2"
        >
          <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55">
            {t("common.cancel")}
          </Text>
        </Pressable>
        <Pressable
          onPress={handleSave}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityLabel={mode === "edit" ? t("common.save") : t("common.create")}
          accessibilityState={{ disabled: !canSave, busy: submitting }}
          android_ripple={{ color: "rgba(0,0,0,0.08)" }}
          className={`px-5 py-2.5 bg-primary ${canSave ? "" : "opacity-40"}`}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FAF4E8" />
          ) : (
            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
              {mode === "edit" ? t("common.save") : t("common.create")}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
