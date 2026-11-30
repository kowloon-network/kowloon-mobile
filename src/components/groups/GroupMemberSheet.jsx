// GroupMemberSheet -- the per-member moderation menu on a group's member list
// (Make admin / Make moderator / Remove role / Remove from group / Block from
// group). Shows ONLY the actions the server says this viewer may take on this
// member (`member.actions` from GET /groups/:id/members; the rules live in
// server methods/groups/moderation.js). Remove and Block ask first; Kowloon
// never tells the person.

import { Alert, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ban, ShieldCheck, ShieldHalf, ShieldOff, UserMinus } from "lucide-react-native";

import { Sheet } from "../ui/Sheet.jsx";
import { useInk } from "../../lib/useInk.js";
import { afterModalCloses } from "../../lib/afterModalCloses.js";
import { toast } from "../../lib/toast.js";

const ICONS = {
  makeAdmin: ShieldCheck,
  makeModerator: ShieldHalf,
  makeMember: ShieldOff,
  remove: UserMinus,
  block: Ban,
};

// Run one moderation action through @kowloon/client.
export function runGroupAction(client, { action, groupId, userId }) {
  const a = client.activities;
  switch (action) {
    case "makeAdmin":
      return a.setGroupRole({ groupId, userId, role: "admin" });
    case "makeModerator":
      return a.setGroupRole({ groupId, userId, role: "moderator" });
    case "makeMember":
      return a.setGroupRole({ groupId, userId, role: "member" });
    case "remove":
      return a.removeGroupMember({ groupId, userId });
    case "block":
      return a.blockFromGroup({ groupId, userId });
    case "unblock":
      return a.unblockFromGroup({ groupId, userId });
    default:
      return Promise.reject(new Error(`Unknown action ${action}`));
  }
}

export function GroupMemberSheet({ visible, onClose, client, groupId, member, viewerId, onDone }) {
  const { t } = useTranslation();
  const ink = useInk();
  if (!member) return null;
  const name = member.name || member.id;
  const self = member.id === viewerId;
  const actions = member.actions || [];

  const label = (action) =>
    self && action === "makeMember" ? t("group.mod.stepDown") : t(`group.mod.${action}`);

  async function run(action) {
    try {
      await runGroupAction(client, { action, groupId, userId: member.id });
      toast.success(
        self && action === "makeMember"
          ? t("group.mod.done.stepDown")
          : t(`group.mod.done.${action}`, { name })
      );
      onDone?.();
    } catch (e) {
      toast.error(t("group.mod.failed"), { detail: e?.message });
    }
  }

  function choose(action) {
    onClose();
    const confirm =
      action === "remove"
        ? [t("group.mod.removeTitle", { name }), t("group.mod.removeBody"), t("group.mod.remove")]
        : action === "block"
        ? [t("group.mod.blockTitle", { name }), t("group.mod.blockBody"), t("group.mod.block")]
        : self && action === "makeMember"
        ? [t("group.mod.stepDownTitle"), t("group.mod.stepDownBody"), t("group.mod.stepDown")]
        : null;
    afterModalCloses(() => {
      if (!confirm) {
        run(action);
        return;
      }
      Alert.alert(
        confirm[0],
        confirm[1],
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: confirm[2], style: "destructive", onPress: () => run(action) },
        ],
        { cancelable: true }
      );
    });
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={t("group.mod.menuTitle", { name })}>
      <View className="pb-2" accessibilityRole="menu">
        {actions.map((action) => {
          const Icon = ICONS[action] || ShieldOff;
          const danger = action === "remove" || action === "block";
          return (
            <Pressable
              key={action}
              onPress={() => choose(action)}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              accessibilityRole="menuitem"
              accessibilityLabel={label(action)}
              className="flex-row items-center px-5 py-3.5"
            >
              <Icon size={16} color={danger ? "#CC272E" : ink(0.85)} strokeWidth={1.75} />
              <Text className={`font-ui text-sm ms-3 ${danger ? "text-error" : "text-base-content"}`}>
                {label(action)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
