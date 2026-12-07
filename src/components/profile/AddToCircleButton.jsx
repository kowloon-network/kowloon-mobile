// AddToCircleButton -- "Add to Circle" (the Kowloon follow) plus its picker:
// a full-screen list of your circles with search, already-in ticks (from the
// server's ?contains), and tap-to-add. Used on profiles (ProfileActions) and
// on person cards in the Discover feed (compact).
//
// Adding someone is private: they are never notified.

import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { sortByPins } from "@kowloon/client";

import { CircleAvatar } from "../circles/CircleAvatar.jsx";
import { useInk } from "../../lib/useInk.js";
import { toast } from "../../lib/toast.js";
import { dirStyle } from "../../lib/textDirection.js";

export function AddToCircleButton({ client, account, targetId, name, compact = false, style }) {
  const { t } = useTranslation();
  const ink = useInk();
  const router = useRouter();
  const displayName = name || targetId || t("profile.thisUser");

  // --- Add to Circle picker --------------------------------------------------
  const [showPicker, setShowPicker] = useState(false);
  const [circles, setCircles] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [addingTo, setAddingTo] = useState(null);
  const [addedTo, setAddedTo] = useState(() => new Set());
  const [circleQuery, setCircleQuery] = useState("");

  const filteredCircles = useMemo(() => {
    const q = circleQuery.trim().toLowerCase();
    return q ? circles.filter((c) => c.name?.toLowerCase().includes(q)) : circles;
  }, [circles, circleQuery]);

  const openPicker = useCallback(async () => {
    if (!client || !account?.id) return;
    setShowPicker(true);
    if (circles.length > 0) return;
    setPickerLoading(true);
    try {
      // `contains` asks the server which of these circles already hold this
      // person, so the ✓ reflects real membership instead of resetting each
      // time the picker opens.
      const res = await client.feeds.getUserCircles({
        userId: account.id,
        contains: targetId,
        limit: 100,
      });
      // Only user-created circles are valid add targets (not System circles);
      // ordered by the user's feed-selector pins so this list matches everywhere.
      const list = (res?.orderedItems ?? res?.items ?? []).filter(
        (c) => c?.id && c?.name && c?.type !== "System"
      );
      const pinned = client?.auth?.getUser?.()?.prefs?.pinnedCircles || [];
      setCircles(sortByPins(list, pinned));
      const already = list.filter((c) => c.contains).map((c) => c.id);
      if (already.length) setAddedTo((prev) => new Set([...prev, ...already]));
    } catch {
      // fail silently — show the empty state in the modal
    } finally {
      setPickerLoading(false);
    }
  }, [client, account?.id, circles.length, targetId]);

  const addToCircle = useCallback(
    async (circle) => {
      if (!client || addingTo) return;
      setAddingTo(circle.id);
      try {
        await client.activities.addToCircle({ circleId: circle.id, memberId: targetId });
        setAddedTo((prev) => new Set([...prev, circle.id]));
        // Matches web's AddToCircleButton wording/shape exactly.
        toast.success(t("profile.addedToCircle", { name: displayName, circle: circle.name }), {
          action: { label: t("profile.view"), onPress: () => router.push(`/circle/${encodeURIComponent(circle.id)}`) },
        });
      } catch (e) {
        toast.error(t("profile.addToCircleFailed", { circle: circle.name }), { detail: e?.message });
      } finally {
        setAddingTo(null);
      }
    },
    [client, targetId, addingTo, displayName, router, t]
  );

  return (
    <View style={style}>
      <Pressable
        onPress={openPicker}
        android_ripple={{ color: "rgba(255,255,255,0.15)" }}
        className={compact ? "bg-primary px-4 py-2 items-center" : "flex-1 bg-primary py-2.5 items-center"}
        accessibilityRole="button"
        accessibilityLabel={compact ? t("discoverFeed.a11y.addPerson", { name: displayName }) : undefined}
      >
        <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
          {t("profile.addToCircle")}
        </Text>
      </Pressable>

      {/* Add-to-Circle picker — full-screen modal (a slide-up sheet clipped its
          last row under Android's nav bar) with a search box at the top. */}
      <Modal
        visible={showPicker}
        animationType="slide"
        onRequestClose={() => setShowPicker(false)}
      >
        <SafeAreaView className="flex-1 bg-base-100" edges={["top", "bottom"]}>
          <View className="flex-row items-center justify-between px-5 py-4">
            <Text
              className="font-ui text-lg text-base-content flex-1 me-3"
              numberOfLines={1}
              accessibilityRole="header"
            >
              {t("profile.addToCircleTitle", { name: displayName })}
            </Text>
            <Pressable
              onPress={() => setShowPicker(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("common.close")}
            >
              <X size={20} color={ink(0.7)} strokeWidth={2} />
            </Pressable>
          </View>

          <View className="px-5 pb-3">
            <TextInput
              value={circleQuery}
              onChangeText={setCircleQuery}
              placeholder={t("profile.searchCircles")}
              accessibilityLabel={t("profile.searchCircles")}
              placeholderTextColor={ink(0.35)}
              autoCorrect={false}
              autoCapitalize="none"
              className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
            />
          </View>

          {pickerLoading ? (
            <View className="py-10 items-center">
              <ActivityIndicator />
            </View>
          ) : (
            <ScrollView keyboardShouldPersistTaps="handled" className="flex-1">
              {filteredCircles.length === 0 ? (
                <View className="px-6 py-10 items-center">
                  <Text className="font-ui text-base text-base-content/55 text-center">
                    {circles.length === 0
                      ? t("profile.noCirclesCreateFirst")
                      : t("profile.noCirclesMatch")}
                  </Text>
                </View>
              ) : (
                filteredCircles.map((circle) => {
                  const isAdded = addedTo.has(circle.id);
                  const isAdding = addingTo === circle.id;
                  return (
                    <Pressable
                      key={circle.id}
                      onPress={() => !isAdded && addToCircle(circle)}
                      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                      className="flex-row items-center justify-between px-5 py-4"
                      accessibilityRole="button"
                      accessibilityState={{ checked: isAdded, busy: isAdding }}
                    >
                      {/* Circle icon: the creator's, or the server's hexagon
                          mosaic of the first six members; CircleAvatar falls
                          back to a people glyph when there is neither. */}
                      <View style={{ opacity: isAdded ? 0.5 : 1 }}>
                        <CircleAvatar circle={circle} size={36} baseUrl={account?.baseUrl} />
                      </View>
                      <View className="flex-1 min-w-0 ms-3 me-3">
                        <Text
                          className={`font-ui text-base leading-tight ${
                            isAdded ? "text-base-content/50" : "text-base-content"
                          }`}
                          numberOfLines={1}
                          style={dirStyle(circle.name)}
                        >
                          {circle.name}
                        </Text>
                        {typeof circle.memberCount === "number" ? (
                          <Text className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/40 mt-0.5">
                            {t("profile.memberCount", { count: circle.memberCount })}
                          </Text>
                        ) : null}
                      </View>
                      {isAdding ? (
                        <ActivityIndicator size="small" />
                      ) : isAdded ? (
                        <Check size={16} color={ink(0.5)} strokeWidth={2.5} />
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </View>
  );
}
