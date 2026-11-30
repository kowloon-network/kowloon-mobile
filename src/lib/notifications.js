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

// ---------------------------------------------------------------------------
// Push-tap decision logic. Pure (no React, no expo) so it can be unit-tested
// with plain node; PushProvider.jsx does the side effects.

// Stable identity for one tap. On a cold start expo-notifications hands the
// same response to BOTH addNotificationResponseReceivedListener and
// getLastNotificationResponseAsync(), and the "last response" survives
// remounts/fast refresh -- so every path must dedupe on this key.
export function pushResponseKey(response) {
  const req = response?.notification?.request;
  if (req?.identifier) return `req:${req.identifier}`;
  const nid = req?.content?.data?.notificationId;
  if (nid) return `notif:${nid}`;
  return null;
}

// Returns true the FIRST time a given response is seen (and records it in
// `seen`, a Set), false for every repeat. A response with no identity at all
// can't be deduped; it is let through.
export function claimPushResponse(seen, response) {
  const key = pushResponseKey(response);
  if (!key) return true;
  const nid = response?.notification?.request?.content?.data?.notificationId;
  const notifKey = nid ? `notif:${nid}` : null;
  if (seen.has(key) || (notifKey && seen.has(notifKey))) return false;
  seen.add(key);
  if (notifKey) seen.add(notifKey);
  return true;
}

// What to do next with a pending push tap, given the current app state.
//   { kind: "wait" }                     -- accounts still hydrating, or the
//                                           navigator isn't mounted yet
//   { kind: "switch", accountId }        -- make this account active first
//   { kind: "navigate", accountId, path } -- open `path` under accountId
//   { kind: "default" }                  -- open nothing account-specific
//                                           (the push is for an account that
//                                           isn't signed in on this device)
// Re-evaluated whenever state changes, so "switch" is followed by
// "navigate" once the switch has taken effect.
export function pushTapPlan({ data, accountsStatus, accountIds, activeId, navReady }) {
  if (accountsStatus === "idle" || accountsStatus === "loading") {
    return { kind: "wait" };
  }
  const ids = Array.isArray(accountIds) ? accountIds : [];
  // Account ids are "@name@server"; compare without regard to case (a
  // sign-in typed with capitals must still match the server's lowercase id),
  // but hand back the id exactly as this device stores it.
  const norm = (v) => String(v || "").toLowerCase();
  const recipientId = data?.recipientId
    ? ids.find((id) => norm(id) === norm(data.recipientId)) || data.recipientId
    : null;
  let accountId;
  if (recipientId) {
    if (!ids.includes(recipientId)) return { kind: "default" };
    if (recipientId !== activeId) return { kind: "switch", accountId: recipientId };
    accountId = recipientId;
  } else {
    // Older servers didn't send a recipient: open under the active account.
    if (!activeId || !ids.includes(activeId)) return { kind: "default" };
    accountId = activeId;
  }
  if (!navReady) return { kind: "wait" };
  return {
    kind: "navigate",
    accountId,
    path: notificationRoute(data) || "/notifications",
  };
}
