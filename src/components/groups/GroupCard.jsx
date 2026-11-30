// GroupCard — list row for groups. Shows icon, name, visibility tag, RSVP
// policy hint, and member count (when present in the source payload — joined
// groups come from the user's Groups system circle as compact subdocs with
// only id/name/icon, so policy and count just won't render).

import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { GroupAvatar } from "./GroupAvatar.jsx";
import { RSVP_POLICIES } from "../../lib/groups.js";
import { dirStyle } from "../../lib/textDirection.js";
// Phrasebook versions of the labels in lib/groups.js (same rules, keyed by
// value so they translate). Shared by the group screens.
export function groupVisibilityText(t, to, serverDomain) {
  if (to === "@public") return t("group.vis.public");
  if (serverDomain && to === `@${serverDomain}`) return t("group.vis.server");
  if (typeof to === "string" && to.startsWith("circle:")) {
    return t("group.vis.privateCircle");
  }
  return t("group.vis.private");
}

export function rsvpPolicyText(t, value) {
  const known = RSVP_POLICIES.some((p) => p.value === value);
  return t(`group.rsvp.${known ? value : "open"}`);
}

export function GroupCard({ group, serverDomain, baseUrl, onPress }) {
  const { t } = useTranslation();
  const visibility = groupVisibilityText(t, group?.to, serverDomain);
  const memberCount = group?.memberCount;
  const hasMeta = typeof group?.to === "string" || typeof memberCount === "number";

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="button"
      className="flex-row items-center px-5 py-4   bg-base-100"
    >
      <GroupAvatar group={group} size={44} baseUrl={baseUrl} />
      <View className="flex-1 ml-3 min-w-0">
        <Text
          className="font-ui text-lg text-base-content leading-tight"
          numberOfLines={1}
          style={dirStyle(group?.name)}
        >
          {group?.name}
        </Text>
        {hasMeta ? (
          <View className="flex-row items-center mt-0.5 flex-wrap">
            {group?.to ? (
              <Text className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55">
                {visibility}
              </Text>
            ) : null}
            {group?.rsvpPolicy ? (
              <>
                <Text className="font-ui text-[11px] text-base-content/40 mx-1.5">
                  ·
                </Text>
                <Text className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55">
                  {rsvpPolicyText(t, group.rsvpPolicy)}
                </Text>
              </>
            ) : null}
            {typeof memberCount === "number" ? (
              <>
                <Text className="font-ui text-[11px] text-base-content/40 mx-1.5">
                  ·
                </Text>
                <Text className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55">
                  {t("common.members", { count: memberCount })}
                </Text>
              </>
            ) : null}
          </View>
        ) : null}
        {group?.summary ? (
          <Text
            className="font-ui text-xs text-base-content/70 leading-snug mt-1"
            numberOfLines={2}
            style={dirStyle(group.summary)}
          >
            {group.summary}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
