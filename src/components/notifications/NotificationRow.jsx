// NotificationRow — single notification.
//
// Editorial layout: avatar on the left, summary in serif, type + relative
// time eyebrow below. Two independent signals (kowloon-design/components/
// Notification.md): a left-edge bar colored by notification type, and a
// small unread dot -- previously this bar itself meant "unread" (one shape
// doing double duty); now unread is its own dot and the bar always shows
// type. Read rows fade. Tap fires onPress (mark read + navigate). The ×
// dismisses.

import { Pressable, Text, View } from "react-native";
import { X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { notificationText } from "@kowloon/client";

import { Avatar } from "../posts/Avatar.jsx";
import { NOTIF_TYPES } from "../../lib/notifications.js";
import { timeAgo } from "../../lib/time.js";
import { useInk } from "../../lib/useInk.js";
import { dirStyle } from "../../lib/textDirection.js";
export function NotificationRow({
  notification,
  baseUrl,
  onPress,
  onDismiss,
}) {
  const ink = useInk();
  const { t } = useTranslation();
  const known = NOTIF_TYPES[notification?.type];
  // Labels come from the phrasebook; NOTIF_TYPES supplies icon + color only.
  const meta = {
    ...(known || { Icon: null }),
    label: known
      ? t(`notif.types.${notification.type}`)
      : notification?.type || t("notif.notification"),
  };
  const Icon = meta.Icon;
  const actor = {
    id: notification?.actorId,
    name: notification?.actorName,
    icon: notification?.actorIcon,
  };
  const unread = !notification?.read;
  const when = timeAgo(notification?.createdAt);
  const summary = notificationText(notification, t) || meta.label;
  // The row is one control for screen readers (open + mark read); dismiss is
  // offered as a custom action so it isn't swallowed by the row on iOS.
  const rowLabel = t(unread ? "notif.a11y.rowUnread" : "notif.a11y.row", {
    summary,
    type: meta.label,
    time: timeAgo(notification?.createdAt, "long"),
  });

  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="button"
      accessibilityLabel={rowLabel}
      accessibilityActions={[{ name: "dismiss", label: t("notif.a11y.dismiss") }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "dismiss") onDismiss?.();
      }}
      className={`flex-row items-center px-5 py-4   bg-base-100 ${
        unread ? "" : "opacity-60"
      }`}
    >
      {/* Type accent bar */}
      <View
        className={`absolute start-0 top-0 bottom-0 w-[3px] ${
          meta.color || "bg-base-content/60"
        }`}
      />

      <Avatar actor={actor} size={40} baseUrl={baseUrl} />
      <View className="flex-1 ms-3 min-w-0">
        <View className="flex-row items-center">
          {unread ? (
            <View className="w-1.5 h-1.5 rounded-full bg-primary me-1.5" />
          ) : null}
          <Text
            className="flex-1 font-ui text-[15px] text-base-content leading-snug"
            numberOfLines={3}
            style={dirStyle(summary)}
          >
            {summary}
          </Text>
        </View>
        <View className="flex-row items-center mt-1">
          {Icon ? (
            <Icon
              size={11}
              color={ink(0.55)}
              strokeWidth={1.75}
            />
          ) : null}
          <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/55 ms-1.5">
            {meta.label}
          </Text>
          <Text className="font-ui text-[10px] text-base-content/40 mx-1.5">
            ·
          </Text>
          <Text className="font-ui text-[10px] text-base-content/55">
            {when}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={onDismiss}
        hitSlop={8}
        android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
        className="ms-2 p-1"
        accessibilityRole="button"
        accessibilityLabel={t("notif.a11y.dismiss")}
      >
        <X size={16} color={ink(0.45)} strokeWidth={1.75} />
      </Pressable>
    </Pressable>
  );
}
