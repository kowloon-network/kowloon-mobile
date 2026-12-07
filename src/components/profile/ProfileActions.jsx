// ProfileActions — the relationship actions for someone else's profile:
// Add to Circle (the Kowloon "follow", see AddToCircleButton), plus Block and
// Mute in an overflow menu.
//
// Kowloon has no follow/unfollow — adding a person to one of your circles IS
// the follow (see [[feedback-no-follow-notifications]]: the target is never
// notified). Block/Mute post the matching outbox activities. Rendered only for
// non-self profiles; the parent decides that.

import { useRef, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { Ban, BellOff, Flag, MoreHorizontal } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ReportSheet } from "../posts/FlagSheet.jsx";

import { useInk } from "../../lib/useInk.js";
import { afterModalCloses } from "../../lib/afterModalCloses.js";
import { toast } from "../../lib/toast.js";
import { dropdownLeft, physicalLeft } from "../../lib/direction.js";
import { AddToCircleButton } from "./AddToCircleButton.jsx";

export function ProfileActions({ client, account, targetId, name }) {
  const { t } = useTranslation();
  const ink = useInk();
  const displayName = name || targetId || t("profile.thisUser");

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
      <AddToCircleButton client={client} account={account} targetId={targetId} name={name} style={{ flex: 1 }} />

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
            className="bg-base-100 border border-base-300"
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

    </View>
  );
}
