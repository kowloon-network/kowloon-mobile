// AddToDiscoveryModal — admin-only "Add to Discovery" flow, shared across
// Post/Circle/Group. Section is resolved automatically from the item's type
// (DiscoverySections are locked one-per-contentType, so there's no picker to
// show — see DISCOVERY_CONTENT_TYPE_BY_REF_TYPE). Preview is a lightweight,
// honest summary of the item, not a literal DiscoveryCard render — the raw
// Post/Circle/Group shapes used elsewhere in the app don't line up field-for-
// field with the resolved card shape /discovery itself produces.

import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { DISCOVERY_CONTENT_TYPE_BY_REF_TYPE } from "@kowloon/client/admin";
import { useTranslation } from "react-i18next";
import { useActiveClient } from "../../lib/useActiveClient.js";
import { useInk } from "../../lib/useInk.js";
import { Sheet } from "../ui/Sheet.jsx";

const NOTE_MAX = 500;

function previewOf(item, refType) {
  if (refType === "Post") {
    return {
      image: item?.featuredImage || item?.image || null,
      title: item?.title || item?.name || null,
      blurb: item?.summary || item?.textPreview || null,
    };
  }
  // Circle / Group
  return {
    image: item?.icon || item?.image || null,
    title: item?.name || null,
    blurb: item?.summary || item?.description || null,
  };
}

export function AddToDiscoveryModal({ item, refType, visible, onClose, onAdded }) {
  const client = useActiveClient();
  const ink = useInk();
  const { t } = useTranslation();
  const [loadingSection, setLoadingSection] = useState(true);
  const [sectionId, setSectionId] = useState(null);
  const [sectionError, setSectionError] = useState(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!visible || !client) return;
    setNote("");
    setSectionId(null);
    setSectionError(null);
    setLoadingSection(true);
    const contentType = DISCOVERY_CONTENT_TYPE_BY_REF_TYPE[refType];
    let cancelled = false;
    client.admin
      .getSections()
      .then((res) => {
        if (cancelled) return;
        const match = (res?.sections ?? []).find(
          (s) => s.contentType === contentType && !s.deletedAt
        );
        if (!match) {
          setSectionError(t("discovery.noSection"));
        } else {
          setSectionId(match.id);
        }
      })
      .catch((e) => {
        if (!cancelled) setSectionError(e?.message || t("discovery.loadSectionsFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoadingSection(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, refType, client, t]);

  const preview = previewOf(item, refType);

  async function handleAdd() {
    if (!sectionId || submitting) return;
    setSubmitting(true);
    try {
      await client.admin.addDiscoveryItem({
        ref: item.id,
        section: sectionId,
        note: note.trim() || undefined,
      });
      onAdded?.();
      onClose();
      Alert.alert(t("discovery.added"));
    } catch (e) {
      Alert.alert(t("discovery.addFailed"), e?.message || t("post.pleaseTryAgain"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("discovery.addTitle")}
      footer={{
        onConfirm: handleAdd,
        confirmDisabled: submitting || !sectionId,
        confirmLabel: submitting ? t("common.adding") : t("common.add"),
      }}
    >
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        <View className="px-5 flex-row items-center mb-4">
          {preview.image ? (
            <Image
              source={{ uri: preview.image }}
              style={{ width: 56, height: 56 }}
              className="bg-base-300"
            />
          ) : (
            <View style={{ width: 56, height: 56 }} className="bg-base-300" />
          )}
          <View className="ml-3 flex-1 min-w-0">
            <Text className="font-ui text-[10px] uppercase tracking-widest text-base-content/50">
              {t(`discovery.refTypes.${refType}`, refType)}
            </Text>
            <Text className="font-ui text-sm font-bold text-base-content" numberOfLines={1}>
              {preview.title || t("discovery.untitled")}
            </Text>
            {preview.blurb ? (
              <Text className="font-ui text-xs text-base-content/60" numberOfLines={1}>
                {preview.blurb}
              </Text>
            ) : null}
          </View>
        </View>

        {loadingSection ? (
          <View className="py-6 items-center">
            <ActivityIndicator />
          </View>
        ) : sectionError ? (
          <Text className="font-ui text-sm text-error px-5 pb-4">{sectionError}</Text>
        ) : (
          <View className="px-5 pb-4">
            <Text className="font-ui text-xs uppercase tracking-widest text-base-content/60 mb-1.5">
              {t("discovery.commentary")}
            </Text>
            <TextInput
              value={note}
              onChangeText={(v) => setNote(v.slice(0, NOTE_MAX))}
              maxLength={NOTE_MAX}
              multiline
              numberOfLines={3}
              placeholder={t("discovery.commentaryPlaceholder")}
              accessibilityLabel={t("discovery.commentary")}
              placeholderTextColor={ink(0.35)}
              className="font-ui text-sm text-base-content border border-base-300 p-2.5"
              style={{ minHeight: 72, textAlignVertical: "top" }}
            />
            <Text
              className="font-ui text-[10px] text-base-content/40 text-right mt-1"
              accessibilityLabel={t("discovery.a11y.noteLength", { count: note.length, max: NOTE_MAX })}
            >
              {note.length}/{NOTE_MAX}
            </Text>
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}
