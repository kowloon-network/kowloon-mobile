// DiscoverFeedItem -- one entry of the Discover feed (GET /discover/feed).
//
// Posts render with the normal PostCard. Groups, circles and people get
// post-style cards of their own -- same white card, padding, byline row and
// type label in the top corner as PostCard -- so the feed reads as one
// stream. Each has its action inline: Join / Request (groups), Add to Circle
// (people), Heart + Save/copy (circles). Tapping the card body opens the
// group page, the profile, or the circle page (never a group's feed).
// "media" items are a horizontal row of square photo/video tiles.
// Any item may carry `pick: { by, note }` -- shown as "Picked by <server>".
// Mirror of the web components/discover/DiscoverFeedItem.jsx.

import { memo, useEffect, useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react-native";
import { discoverMediaTile } from "@kowloon/client";

import { PostCard } from "../posts/PostCard.jsx";
import { Avatar } from "../posts/Avatar.jsx";
import { GroupAvatar } from "../groups/GroupAvatar.jsx";
import { CircleAvatar } from "../circles/CircleAvatar.jsx";
import { CircleHeartButton } from "../circles/CircleHeartButton.jsx";
import { CopyCircleMenu } from "../circles/CopyCircleMenu.jsx";
import { AddToCircleButton } from "../profile/AddToCircleButton.jsx";
import { groupVisibilityText, rsvpPolicyText } from "../groups/GroupCard.jsx";
import { DiscoverMediaTile } from "./DiscoverMediaTile.jsx";
import { useActiveClient } from "../../lib/useActiveClient.js";
import { joinNeedsApproval } from "../../lib/groups.js";
import { resolveImageUrl } from "../../lib/resolveImageUrl.js";
import { useInk } from "../../lib/useInk.js";
import { toast } from "../../lib/toast.js";
import { dirStyle } from "../../lib/textDirection.js";
import { selectActiveAccount } from "../../state/accountsSlice.js";

const TILE = 150;

// ── Shared chrome ────────────────────────────────────────────────────────────

function PickLabel({ pick }) {
  const { t } = useTranslation();
  const ink = useInk();
  if (!pick) return null;
  return (
    <View className="px-5 pt-4 -mb-2 bg-base-100">
      <View className="flex-row items-center">
        <Sparkles size={12} color={ink(0.55)} strokeWidth={1.9} />
        <Text className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/60 ms-1.5" numberOfLines={1}>
          {t("discoverFeed.pickedBy", { server: pick.by || "" })}
        </Text>
      </View>
      {pick.note ? (
        <Text className="font-reading italic text-sm text-base-content/75 mt-1 leading-snug" style={dirStyle(pick.note)}>
          {pick.note}
        </Text>
      ) : null}
    </View>
  );
}

// The card's top row: avatar, name and a second line on the start side; the
// kind label and a count on the end side (where PostCard shows type + time).
// The header is the card's accessible link (the whole card is tappable too,
// but isn't one accessible element -- that would hide the buttons inside it
// from screen readers, same as PostCard).
function CardHeader({ avatar, name, sub, kindLabel, count, onPress, a11yLabel }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center mb-3"
      accessibilityRole="link"
      accessibilityLabel={a11yLabel}
    >
      {avatar}
      <View className="flex-1 min-w-0 ms-3">
        <Text className="font-ui font-medium text-base text-base-content" numberOfLines={1} style={dirStyle(name)}>
          {name}
        </Text>
        {sub ? (
          <Text className="font-ui text-xs text-base-content/50" numberOfLines={1} style={dirStyle(sub)}>
            {sub}
          </Text>
        ) : null}
      </View>
      <View className="items-end ms-2">
        <Text className="font-ui text-[10px] uppercase tracking-[0.16em] text-secondary">{kindLabel}</Text>
        {count ? <Text className="font-ui text-xs text-base-content/50 mt-0.5">{count}</Text> : null}
      </View>
    </Pressable>
  );
}

function Banner({ uri }) {
  if (!uri) return null;
  return (
    <Image
      source={{ uri }}
      style={{ width: "100%", aspectRatio: 2.5 }}
      resizeMode="cover"
      className="mb-3 bg-base-200"
      accessible={false}
    />
  );
}

function Summary({ text }) {
  if (!text) return null;
  return (
    <Text className="font-reading text-base text-base-content/80 leading-snug mb-3" numberOfLines={4} style={dirStyle(text)}>
      {text}
    </Text>
  );
}

// Outline action (secondary) -- the primary one is the filled AddToCircleButton
// / Join button.
function OutlineButton({ label, onPress, a11yLabel, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ disabled: !!disabled }}
      className="border border-base-300 px-4 py-2 items-center"
    >
      <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content">{label}</Text>
    </Pressable>
  );
}

// ── Group ────────────────────────────────────────────────────────────────────

function GroupItem({ group }) {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const baseUrl = client?.http?.baseUrl;
  // idle -> busy -> joined | pending
  const [state, setState] = useState("idle");
  const needsApproval = joinNeedsApproval(group.rsvpPolicy, true);
  const inviteOnly = group.rsvpPolicy === "inviteOnly";
  const href = `/group/${encodeURIComponent(group.id)}`;

  async function join() {
    if (!client || state !== "idle") return;
    setState("busy");
    try {
      const res = await client.activities.joinGroup({ groupId: group.id });
      const status = res?.result?.status || res?.status;
      const pending = status ? status === "pending" : needsApproval;
      setState(pending ? "pending" : "joined");
      toast.success(
        pending
          ? t("discoverFeed.requestSent", { name: group.name })
          : t("discoverFeed.joined", { name: group.name })
      );
    } catch (e) {
      setState("idle");
      toast.error(needsApproval ? t("group.requestFailedTitle") : t("group.joinFailedTitle"), {
        detail: e?.message,
      });
    }
  }

  const sub = [groupVisibilityText(t, group.to, account?.server), rsvpPolicyText(t, group.rsvpPolicy)]
    .filter(Boolean)
    .join(" · ");
  const count =
    typeof group.memberCount === "number" ? t("common.members", { count: group.memberCount }) : null;

  return (
    <Pressable
      onPress={() => router.push(href)}
      android_ripple={{ color: "rgba(0,0,0,0.04)" }}
      className="bg-base-100 px-5 py-5"
      accessible={false}
    >
      <CardHeader
        avatar={<GroupAvatar group={group} size={44} baseUrl={baseUrl} />}
        name={group.name}
        sub={sub}
        kindLabel={t("discoverFeed.kind.group")}
        onPress={() => router.push(href)}
        a11yLabel={t("discoverFeed.a11y.openGroup", { name: group.name })}
        count={count}
      />
      <Banner uri={resolveImageUrl(group.image, baseUrl)} />
      <Summary text={group.summary} />
      <View className="flex-row items-center" style={{ gap: 8 }}>
        {state === "joined" ? (
          <OutlineButton label={t("discoverFeed.openGroup")} onPress={() => router.push(href)} />
        ) : state === "pending" ? (
          <OutlineButton label={t("discoverFeed.requested")} disabled />
        ) : inviteOnly ? null : (
          <Pressable
            onPress={join}
            disabled={state === "busy"}
            android_ripple={{ color: "rgba(255,255,255,0.15)" }}
            accessibilityRole="button"
            accessibilityLabel={
              needsApproval
                ? t("discoverFeed.a11y.requestGroup", { name: group.name })
                : t("discoverFeed.a11y.joinGroup", { name: group.name })
            }
            accessibilityState={{ busy: state === "busy" }}
            className="bg-primary px-4 py-2 items-center"
          >
            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
              {state === "busy" ? "…" : needsApproval ? t("group.request") : t("group.join")}
            </Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

// ── Person ───────────────────────────────────────────────────────────────────

function PersonItem({ person }) {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const baseUrl = client?.http?.baseUrl;
  const name = person.name || person.username || person.id;
  const count =
    typeof person.postCount === "number" ? t("discoverFeed.postCount", { count: person.postCount }) : null;

  return (
    <Pressable
      onPress={() => router.push(`/user/${encodeURIComponent(person.id)}`)}
      android_ripple={{ color: "rgba(0,0,0,0.04)" }}
      className="bg-base-100 px-5 py-5"
      accessible={false}
    >
      <CardHeader
        avatar={<Avatar actor={{ id: person.id, name, icon: person.icon }} size={44} baseUrl={baseUrl} />}
        name={name}
        sub={person.id}
        kindLabel={t("discoverFeed.kind.person")}
        onPress={() => router.push(`/user/${encodeURIComponent(person.id)}`)}
        a11yLabel={t("discoverFeed.a11y.openProfile", { name })}
        count={count}
      />
      <Banner uri={resolveImageUrl(person.featuredImage, baseUrl)} />
      {person.subtitle ? (
        <Text className="font-ui text-sm font-bold text-base-content mb-1" numberOfLines={2} style={dirStyle(person.subtitle)}>
          {person.subtitle}
        </Text>
      ) : null}
      <Summary text={person.summary} />
      {account ? (
        <View className="flex-row">
          <AddToCircleButton client={client} account={account} targetId={person.id} name={name} compact />
        </View>
      ) : null}
    </Pressable>
  );
}

// ── Circle ───────────────────────────────────────────────────────────────────

function CircleItem({ circle }) {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const baseUrl = client?.http?.baseUrl;
  // The feed card has no member list; Save/copy needs one, so fetch the
  // full circle once (one per page at most).
  const [full, setFull] = useState(null);
  useEffect(() => {
    if (!client || !account) return;
    let cancelled = false;
    client.feeds
      .getCircle({ circleId: circle.id })
      .then((res) => {
        if (!cancelled) setFull(res?.item || res?.circle || res || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [client, account, circle.id]);

  const ownerName = circle.actor?.name || circle.actorId;
  return (
    <Pressable
      onPress={() => router.push(`/circle/${encodeURIComponent(circle.id)}`)}
      android_ripple={{ color: "rgba(0,0,0,0.04)" }}
      className="bg-base-100 px-5 py-5"
      accessible={false}
    >
      <CardHeader
        avatar={<CircleAvatar circle={circle} size={44} baseUrl={baseUrl} />}
        name={circle.name}
        sub={ownerName ? t("discoverFeed.byOwner", { name: ownerName }) : null}
        kindLabel={t("discoverFeed.kind.circle")}
        onPress={() => router.push(`/circle/${encodeURIComponent(circle.id)}`)}
        a11yLabel={t("discoverFeed.a11y.openCircle", { name: circle.name })}
        count={t("common.members", { count: circle.memberCount ?? 0 })}
      />
      <Summary text={circle.summary} />
      {account ? (
        <View className="flex-row items-center" style={{ gap: 12 }}>
          <CircleHeartButton circle={circle} client={client} />
          <CopyCircleMenu circle={{ ...circle, ...(full || {}) }} compact />
        </View>
      ) : null}
    </Pressable>
  );
}

// ── Media row ────────────────────────────────────────────────────────────────

function MediaRow({ posts }) {
  const { t } = useTranslation();
  const client = useActiveClient();
  const baseUrl = client?.http?.baseUrl;
  const tiles = (posts || []).map(discoverMediaTile).filter(Boolean);
  if (!tiles.length) return null;
  return (
    <View className="bg-base-100 py-5" accessibilityLabel={t("discoverFeed.a11y.mediaRow")}>
      <Text accessibilityRole="header" className="font-ui uppercase tracking-[0.16em] text-[10px] text-base-content/55 px-5 mb-3">
        {t("discoverFeed.mediaTitle")}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {tiles.map((tile) => (
          <DiscoverMediaTile key={tile.id} item={tile} size={TILE} baseUrl={baseUrl} showAuthor />
        ))}
      </ScrollView>
    </View>
  );
}

// ── Entry point ──────────────────────────────────────────────────────────────

export const DiscoverFeedItem = memo(function DiscoverFeedItem({ item, onRemove }) {
  let body = null;
  switch (item?.kind) {
    case "post":
      body = <PostCard post={item.post} onRemove={onRemove} />;
      break;
    case "group":
      body = <GroupItem group={item.group} />;
      break;
    case "person":
      body = <PersonItem person={item.person} />;
      break;
    case "circle":
      body = <CircleItem circle={item.circle} />;
      break;
    case "media":
      body = <MediaRow posts={item.posts} />;
      break;
    default:
      return null;
  }
  if (!item.pick) return body;
  return (
    <View>
      <PickLabel pick={item.pick} />
      {body}
    </View>
  );
});
