// Notification type metadata + route resolution.
//
// The server-built `href` field is unreliable in dev (literal "undefined://"
// scheme, bare mongo IDs instead of full kowloon IDs). The notification
// payload also carries `objectType` ("Post" | "Group" | "Circle" | "Page")
// and `objectId` (full kowloon ID like "post:abc@domain") — those are clean
// and stable, so we route off them instead of parsing href.

import {
  Check,
  Flag,
  MessageCircle,
  Newspaper,
  Smile,
  Users,
} from "lucide-react-native";
import { t } from "./i18n.js";

// `follow` is intentionally absent — adding someone to a circle is a private
// act of curation in Kowloon, the followed person is never notified. See
// feedback_no_follow_notifications memory.
//
// `color` is the left-edge bar's fill (kowloon-design/components/Notification.md)
// -- type is the bar's signal now, unread state is a separate dot, so the
// icon itself stays a single muted ink color regardless of type. Mirrors
// web's NOTIF_COLORS (NotificationsPage.jsx).
export const NOTIF_TYPES = {
  reply: { get label() { return t("notif.types.reply"); }, Icon: MessageCircle, color: "bg-primary" },
  react: { get label() { return t("notif.types.react"); }, Icon: Smile, color: "bg-error" },
  new_post: { get label() { return t("notif.types.new_post"); }, Icon: Newspaper, color: "bg-base-content/60" },
  join_request: { get label() { return t("notif.types.join_request"); }, Icon: Users, color: "bg-secondary" },
  join_approved: { get label() { return t("notif.types.join_approved"); }, Icon: Check, color: "bg-secondary" },
  moderation: { get label() { return t("notif.types.moderation"); }, Icon: Flag, color: "bg-warning" },
};

// Returns the mobile router path for a notification, or null if we can't
// route this one (e.g. an unrecognized objectType, or a User reference with
// no profile screen yet).
export function notificationRoute(notification) {
  // Staff notices (a new report; a moderator changed who's defederated)
  // carry only an href into the admin panel.
  const adminPath = String(notification?.href || "").match(/\/admin\/moderation(?:\/([^/?#]+))?/);
  if (notification?.type === "moderation" && adminPath && !notification?.objectType) {
    return adminPath[1] ? `/admin/report/${adminPath[1]}` : "/admin/moderation";
  }
  const t = notification?.objectType;
  const id = notification?.objectId;
  if (!t || !id) return null;
  const enc = encodeURIComponent(id);
  switch (t) {
    case "Post":
      return `/post/${enc}`;
    case "Group":
      // Owner gets dropped on the moderation queue for join requests; everyone
      // else lands on the group detail.
      return notification?.type === "join_request"
        ? `/group/${enc}/pending`
        : `/group/${enc}`;
    case "Circle":
      return `/circle/${enc}`;
    case "Page":
      return `/pages/${enc}`;
    default:
      // "User" lands here; no profile screen yet so we don't route.
      return null;
  }
}
