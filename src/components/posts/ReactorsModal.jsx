// ReactorsModal — who reacted to a post, and with what (#63, same feature as
// web's PostReacts.jsx). Fetched on demand via client.feeds.getReacts(), not
// pre-loaded with the post.

import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Avatar } from "./Avatar.jsx";
import { useActiveClient } from "../../lib/useActiveClient.js";
import { selectActiveAccount } from "../../state/accountsSlice.js";
import { dirStyle } from "../../lib/textDirection.js";
import { useInk } from "../../lib/useInk.js";

export function ReactorsModal({ visible, postId, onClose }) {
  const { t } = useTranslation();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const router = useRouter();
  const ink = useInk();
  const [reacts, setReacts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!client || !postId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await client.feeds.getReacts({ postId });
      setReacts(res?.orderedItems ?? res?.items ?? []);
    } catch (e) {
      setError(e?.message || t("reacts.loadFailed"));
    } finally {
      setLoading(false);
    }
  }, [client, postId, t]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <Pressable
          className="flex-1"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.closeSelf")}
        />
        <SafeAreaView edges={["bottom"]} className="bg-base-100 max-h-[70%]">
          {/* Same eyebrow header as the shared Sheet (ui/Sheet.jsx), not a
              coloured bar -- matches the app's other themed sheets. */}
          <View className="flex-row items-center justify-between px-5 pt-4 pb-3 border-b border-base-200">
            <Text accessibilityRole="header" className="font-ui uppercase tracking-[0.18em] text-[11px] text-base-content/45">
              {t("reacts.title")}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
            >
              <X size={18} color={ink(0.55)} strokeWidth={1.75} />
            </Pressable>
          </View>
          {loading ? (
            <View className="py-10 items-center">
              <ActivityIndicator />
            </View>
          ) : error ? (
            <Text className="py-10 text-center font-ui text-sm text-error">{error}</Text>
          ) : reacts.length === 0 ? (
            <Text className="py-10 text-center font-ui text-xs uppercase tracking-widest text-base-content/40">
              {t("reacts.empty")}
            </Text>
          ) : (
            <ScrollView>
              {reacts.map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => {
                    onClose();
                    router.push(`/user/${encodeURIComponent(r.actorId)}`);
                  }}
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  accessibilityRole="link"
                  accessibilityLabel={t("reacts.a11y.reactor", {
                    name: r.actor?.name ?? r.actor?.username ?? r.actorId,
                    emoji: r.emoji,
                  })}
                  className="flex-row items-center px-5 py-3 border-b border-base-200"
                >
                  <Avatar actor={r.actor ?? { id: r.actorId }} size={32} baseUrl={account?.baseUrl} />
                  <Text className="flex-1 font-ui text-sm text-base-content ms-3" numberOfLines={1} style={dirStyle(r.actor?.name ?? r.actor?.username ?? r.actorId)}>
                    {r.actor?.name ?? r.actor?.username ?? r.actorId}
                  </Text>
                  <Text style={{ fontSize: 18, lineHeight: 22 }}>{r.emoji}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}
