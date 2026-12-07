// FlagSheet -- bottom sheet for reporting a post, person, reply or group.
// ReportSheet (below) wraps it with the submit step for any target.
//
// Fetches flagOptions from GET / (settings.flagOptions) when opened so the
// list always reflects whatever the server admin has configured. Falls back to
// a minimal hardcoded set if the server info fetch fails.

import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  Alert,
} from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { useTranslation } from "react-i18next";
import { t as translate } from "../../lib/i18n.js";
import { dirStyle } from "../../lib/textDirection.js";
// Used only when the server sends no flagOptions. Labels are looked up in
// the phrasebook (post.flagReasons.<key>) when the list is shown.
const FALLBACK_REASON_KEYS = ["spam", "harassment", "misinformation", "other"];
const fallbackReasons = () =>
  FALLBACK_REASON_KEYS.map((key) => ({
    key,
    label: translate(`post.flagReasons.${key}.label`),
    description: translate(`post.flagReasons.${key}.description`),
  }));

// Heading and thank-you text for each kind of thing that can be reported.
// Unknown nouns fall back to the generic wording.
const REPORT_NOUNS = ["post", "reply", "person", "group"];
const nounKey = (noun) => (REPORT_NOUNS.includes(noun) ? noun : "other");

export function FlagSheet({ visible, onClose, onSubmit, client, noun = "post" }) {
  const { t } = useTranslation();
  const [reasons, setReasons] = useState([]);
  const [loading, setLoading] = useState(false);

  // Fetch server's configured flag options each time the sheet opens.
  // Results aren't cached here — the server round-trip is fast, and
  // caching would stale if an admin changes the options between opens.
  useEffect(() => {
    if (!visible || !client) return;
    let cancelled = false;
    setLoading(true);
    client.feeds
      .getServerInfo()
      .then((info) => {
        if (cancelled) return;
        const opts = info?.settings?.flagOptions;
        if (opts && typeof opts === "object" && Object.keys(opts).length > 0) {
          setReasons(
            Object.entries(opts).map(([key, val]) => ({
              key,
              label: val?.label || key,
              description: val?.description || "",
            }))
          );
        } else {
          setReasons(fallbackReasons());
        }
      })
      .catch(() => {
        if (!cancelled) setReasons(fallbackReasons());
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, client]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Dimmed backdrop — tap anywhere outside the panel to cancel */}
      <Pressable
        style={{
          flex: 1,
          justifyContent: "flex-end",
          backgroundColor: "rgba(0,0,0,0.45)",
        }}
        onPress={onClose}
        accessible={false}
      >
        {/* Panel — stop tap propagation so it doesn't close on inner taps */}
        <Pressable
          onPress={() => {}}
          accessible={false}
          style={{ maxHeight: "75%" }}
          className="bg-base-100  "
        >
          {/* Header */}
          <View className="px-5 pt-4 pb-3  ">
            <Text accessibilityRole="header" className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/45 mb-1.5">
              {t(`post.reportTitle.${nounKey(noun)}`)}
            </Text>
            <Text className="font-ui text-sm text-base-content/70">
              {t("post.reportIntro")}
            </Text>
          </View>

          {loading ? (
            <View className="py-10 items-center">
              <ActivityIndicator />
            </View>
          ) : (
            <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
              {reasons.map((r, i) => (
                <Pressable
                  key={r.key}
                  onPress={() => onSubmit(r.key)}
                  android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                  accessibilityRole="button"
                  className={`px-5 py-3.5 ${
                    i < reasons.length - 1 ? " " : ""
                  }`}
                >
                  <Text className="font-ui text-sm text-base-content">
                    {r.label}
                  </Text>
                  {r.description ? (
                    <Text
                      className="font-ui text-xs text-base-content/50 mt-0.5"
                      numberOfLines={2}
                      style={dirStyle(r.description)}
                    >
                      {r.description}
                    </Text>
                  ) : null}
                </Pressable>
              ))}
            </ScrollView>
          )}

          {/* Cancel — full-width, heavy  on top to visually separate */}
          <Pressable
            onPress={onClose}
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            className="  px-5 py-4 items-center"
            accessibilityRole="button"
          >
            <Text className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content">
              {t("common.cancel")}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// Report anything: opens the reason list and files the Flag. `noun` is what
// the person is reporting ("person", "reply", "group") for the heading and
// the thank-you message.
export function ReportSheet({ visible, onClose, client, targetId, noun = "post" }) {
  const { t } = useTranslation();
  async function submit(reason) {
    onClose();
    try {
      await client.activities.flag({ targetId, reason });
      Alert.alert(t("post.reportedTitle"), t(`post.reportThanks.${nounKey(noun)}`));
    } catch (e) {
      Alert.alert(t("post.reportFailed"), e?.message || t("post.pleaseTryAgain"));
    }
  }
  return (
    <FlagSheet visible={visible} onClose={onClose} onSubmit={submit} client={client} noun={noun} />
  );
}
