// CircleCard — a tappable row for a circle in a list. Icon + name + member
// count + visibility tag, editorial hard-edged styling.

import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { CircleAvatar } from "./CircleAvatar.jsx";
import { dirStyle } from "../../lib/textDirection.js";
// Phrasebook version of circleVisibilityLabel in lib/circles.js (same rules:
// "@public", "@<domain>", otherwise self-only). Shared by the circle screens.
export function circleVisibilityText(t, to, serverDomain) {
  if (to === "@public") return t("circle.public");
  if (serverDomain && to === `@${serverDomain}`) return t("visibility.community.label");
  return t("circle.onlyMe");
}

export function CircleCard({ circle, serverDomain, baseUrl, onPress }) {
  const { t } = useTranslation();
  const visibility = circleVisibilityText(t, circle?.to, serverDomain);
  const memberCount = circle?.memberCount;

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="button"
      className="flex-row items-center px-5 py-4   bg-base-100"
    >
      <CircleAvatar circle={circle} size={44} baseUrl={baseUrl} />
      <View className="flex-1 ms-3 min-w-0">
        <Text
          className="font-ui text-lg text-base-content leading-tight"
          numberOfLines={1}
          style={dirStyle(circle?.name)}
        >
          {circle?.name}
        </Text>
        <View className="flex-row items-center mt-0.5">
          <Text className="font-ui text-[11px] uppercase tracking-[0.14em] text-base-content/55">
            {visibility}
          </Text>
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
        {circle?.summary ? (
          <Text
            className="font-ui text-xs text-base-content/70 leading-snug mt-1"
            numberOfLines={2}
            style={dirStyle(circle.summary)}
          >
            {circle.summary}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
