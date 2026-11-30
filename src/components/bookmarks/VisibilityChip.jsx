// Tiny visibility indicator for a bookmark or folder. Renders an icon
// (and label, when not compact) reflecting the `to` audience. Kept here
// alongside BookmarkTree so the tree is self-contained.

import { Text, View } from "react-native";
import { Globe, Server, Users, Lock } from "lucide-react-native";

import { useTranslation } from "react-i18next";

import { useInk } from "../../lib/useInk.js";

// Labels are phrasebook keys; the chip translates them at render.
function describe(to) {
  if (!to || to === "@public") return { Icon: Globe, label: "visibility.public.label" };
  if (typeof to === "string" && to.startsWith("circle:")) {
    return { Icon: Users, label: "visibility.audience.label" };
  }
  if (typeof to === "string" && to.startsWith("group:")) {
    return { Icon: Users, label: "bookmark.group" };
  }
  if (typeof to === "string" && to.startsWith("@")) {
    // "@user@domain" (two segments) is self-only; "@domain" (one) is server.
    const isUserHandle = to.slice(1).includes("@");
    return isUserHandle
      ? { Icon: Lock, label: "visibility.onlyMe.label" }
      : { Icon: Server, label: "visibility.server.label" };
  }
  return { Icon: Lock, label: "visibility.onlyMe.label" };
}

export function VisibilityChip({ to, compact = false }) {
  const { t } = useTranslation();
  const ink = useInk();
  const { Icon, label: labelKey } = describe(to);
  const label = t(labelKey);
  const size = compact ? 11 : 12;
  return (
    <View
      className="flex-row items-center"
      accessible
      accessibilityLabel={t("visibility.a11y.audience", {
        label: t("bookmark.visibility"),
        value: label,
      })}
    >
      <Icon size={size} color={ink(0.55)} strokeWidth={1.75} />
      {compact ? null : (
        <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/55 ml-1">
          {label}
        </Text>
      )}
    </View>
  );
}
