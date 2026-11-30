// ProfileActions — the relationship actions for someone else's profile:
// Add to Circle (the Kowloon "follow"), plus Block and Mute in an overflow menu.
//
// Kowloon has no follow/unfollow — adding a person to one of your circles IS
// the follow (see [[feedback-no-follow-notifications]]: the target is never
// notified). Block/Mute post the matching outbox activities. Rendered only for
// non-self profiles; the parent decides that.

import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ban, BellOff, Check, Flag, MoreHorizontal, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ReportSheet } from "../posts/FlagSheet.jsx";
import { sortByPins } from "@kowloon/client";

import { useInk } from "../../lib/useInk.js";
import { afterModalCloses } from "../../lib/afterModalCloses.js";
import { toast } from "../../lib/toast.js";
import { dirStyle } from "../../lib/textDirection.js";
import { dropdownLeft, physicalLeft } from "../../lib/direction.js";
export function ProfileActions({ client, account, targetId, name }) {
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

  // --- Overflow menu (Block / Mute) ------------------------------------------
  const triggerRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const [reportOpen, setReportOpen] = useState(false);

  function openMenu() {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      setMenuPos({ top: y + h + 4, left: dropdownLeft({ x, w, width: 200 }) });
      setMenuOpen(true);
    });
  }

  function confirmBlock() {
    setMenuOpen(false);
    Alert.alert(
      t("profile.blockTitle", { name: displayName }),
      t("profile.blockBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.block"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.activities.block({ userId: targetId });
              toast.success(t("profile.blockedToast"), {
                detail: t("profile.blockedDetail", { name: displayName }),
              });
            } catch (e) {
              toast.error(t("profile.blockFailedToast"), { detail: e?.message });
            }
          },
        },
      ],
      { cancelable: true }
    );
  }

  function confirmMute() {
    setMenuOpen(false);
    Alert.alert(
      t("profile.muteTitle", { name: displayName }),
      t("profile.muteBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.mute"),
          style: "destructive",
          onPress: async () => {
            try {
              await client.activities.mute({ userId: targetId });
              toast.success(t("profile.mutedToast"), {
                detail: t("profile.mutedDetail", { name: displayName }),
              });
            } catch (e) {
              toast.error(t("profile.muteFailedToast"), { detail: e?.message });
            }
          },
        },
      ],
      { cancelable: true }
    );
  }

  return (
    <View className="flex-row items-center px-5 pb-4" style={{ gap: 8 }}>
      <Pressable
        onPress={openPicker}
        android_ripple={{ color: "rgba(255,255,255,0.15)" }}
        className="flex-1 bg-primary py-2.5 items-center"
        accessibilityRole="button"
      >
        <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
          {t("profile.addToCircle")}
        </Text>
      </Pressable>

      <Pressable
        ref={triggerRef}
        onPress={openMenu}
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        className="bg-base-200 px-4 py-2.5 items-center justify-center"
        accessibilityRole="button"
        accessibilityLabel={t("profile.a11y.moreOptions")}
        accessibilityState={{ expanded: menuOpen }}
      >
        <MoreHorizontal size={18} color={ink(0.7)} strokeWidth={2} />
      </Pressable>

      {/* Overflow menu — anchored below the trigger. */}
      <Modal visible={menuOpen} transparent animationType="none" onRequestClose={() => setMenuOpen(false)}>
        <Pressable className="flex-1" onPress={() => setMenuOpen(false)} accessible={false}>
          <Pressable
            onPress={() => {}}
            style={{ position: "absolute", top: menuPos.top, ...physicalLeft(menuPos.left), width: 200 }}
            className="bg-base-100"
            accessible={false}
            accessibilityViewIsModal
          >
            <Pressable
              onPress={confirmMute}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-4 py-3"
              accessibilityRole="menuitem"
            >
              <BellOff size={15} color={ink(0.85)} strokeWidth={1.75} />
              <Text className="font-ui text-sm ms-3 text-base-content">{t("common.mute")}</Text>
            </Pressable>
            <Pressable
              onPress={confirmBlock}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-4 py-3"
              accessibilityRole="menuitem"
            >
              <Ban size={15} color="#CC272E" strokeWidth={1.75} />
              <Text className="font-ui text-sm ms-3 text-error">{t("common.block")}</Text>
            </Pressable>
            <Pressable
              onPress={() => { setMenuOpen(false); afterModalCloses(() => setReportOpen(true)); }}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-4 py-3"
              accessibilityRole="menuitem"
            >
              <Flag size={15} color={ink(0.85)} strokeWidth={1.75} />
              <Text className="font-ui text-sm ms-3 text-base-content">{t("common.report")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        client={client}
        targetId={targetId}
        noun="person"
      />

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
              className="bg-base-200 px-3 py-2.5 font-ui text-base text-base-content"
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
                      <View className="flex-1 min-w-0 me-3">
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
