// AudienceSelector — choose who a post is addressed to.
//
// Modeled on the web CircleSelector: Public / Server options plus the user's
// circles. The selected value is the actual `to` string the server expects:
// "@public", "@<domain>", or a circle ID. Single-select; opens as a bottom
// sheet so it works from the bottom of the composer.

import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSelector } from "react-redux";

import { useActiveClient } from "../../lib/useActiveClient.js";
import { selectActiveAccount } from "../../state/accountsSlice.js";
import { orderUserCircles } from "../../lib/orderCircles.js";
import { useJoinedGroups } from "../../lib/useJoinedGroups.js";
import { Sheet } from "../ui/Sheet.jsx";
import { CircleAvatar } from "../circles/CircleAvatar.jsx";
import { GroupAvatar } from "../groups/GroupAvatar.jsx";
import { useTranslation } from "react-i18next";

// `allowPrivate` opts in to a self-only ("Only Me") tier, addressed to the
// user's own ID. Off by default — bookmarks enable it; the post composer does not.
// `compact` shrinks the trigger's own padding to just its text line-height --
// for the composer's sticky audience/image/location bar, where the outer bar
// already carries its own (already-reduced) padding and this control's
// normal py-2.5 was stacking on top of it, making the whole bar much taller
// than the icon buttons next to it.
export function AudienceSelector({
  value,
  onChange,
  allowPrivate = false,
  constrainTo = null,
  label,
  title,
  compact = false,
}) {
  const { t } = useTranslation();
  const account = useSelector(selectActiveAccount);
  const client = useActiveClient();
  const [open, setOpen] = useState(false);
  const [circles, setCircles] = useState([]);
  // Groups the viewer belongs to are always addressable (below circles),
  // mirroring the Feed selector (#67). Same source: the Groups system circle.
  const { groups, refresh: refreshGroups } = useJoinedGroups();

  const serverTo = account?.server ? `@${account.server}` : "@public";
  const selfId = account?.id;

  // When constrainTo is set (the reply/react selectors), disable any option
  // broader than the post's own audience — you can't let people who can't see
  // the post interact with it. "Only Me" (self) is always allowed.
  function optionEnabled(optValue) {
    if (!constrainTo) return true; // the post's own audience selector: no limit
    if (optValue === selfId) return true; // Only Me is the narrowest, always ok
    if (constrainTo === "@public" || constrainTo === "public") return true; // public: anything goes
    // Server / community constraint — matches "@<domain>" (any domain, incl.
    // federated), "@server", or "server". Everything but Public is allowed.
    const isServerConstraint =
      constrainTo === serverTo ||
      constrainTo === "@server" ||
      constrainTo === "server" ||
      (/^@[a-z0-9.-]+$/i.test(constrainTo) && constrainTo !== "@public");
    if (isServerConstraint) return optValue !== "@public";
    if (constrainTo === selfId) return optValue === selfId; // just-me post: only just-me
    return optValue === constrainTo; // constrainTo is a specific circle
  }

  const audienceOptions = useMemo(
    () => [
      {
        value: "@public",
        label: t("visibility.public.label"),
        summary: t("visibility.public.summary"),
      },
      {
        value: serverTo,
        label: t("visibility.community.label"),
        summary: t("visibility.community.summary", {
          server: account?.serverName || account?.server || t("visibility.thisServer"),
        }),
      },
      ...(allowPrivate && account?.id
        ? [
            {
              value: account.id,
              label: t("visibility.onlyMe.label"),
              summary: t("visibility.onlyMe.summary"),
            },
          ]
        : []),
    ],
    [serverTo, account?.serverName, account?.server, allowPrivate, account?.id, t]
  );

  // Load the user's circles once we have a client.
  useEffect(() => {
    if (!client || !account?.id) return;
    let cancelled = false;
    client.feeds
      .getUserCircles({ userId: account.id })
      .then((res) => {
        const items = res?.orderedItems || res?.items || [];
        if (!cancelled) {
          const pinned = client?.auth?.getUser?.()?.prefs?.pinnedCircles || [];
          setCircles(orderUserCircles(items, account?.id, pinned));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [client, account?.id]);

  const currentLabel =
    audienceOptions.find((a) => a.value === value)?.label ||
    circles.find((c) => c.id === value)?.name ||
    groups.find((g) => g.id === value)?.name ||
    t("visibility.public.label");
  const triggerLabel = label ?? t("visibility.to");
  const sheetTitle = title ?? t("visibility.postAudience");

  function select(v) {
    onChange(v);
    setOpen(false);
  }

  return (
    <>
      <Pressable
        onPress={() => {
          refreshGroups?.(); // pick up newly-joined groups on open
          setOpen(true);
        }}
        className={`flex-row items-center ${compact ? "px-1 py-0" : "px-3 py-2.5"}`}
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        accessibilityRole="button"
        accessibilityLabel={t("visibility.a11y.audience", { label: triggerLabel, value: currentLabel })}
      >
        <Text className="font-ui uppercase tracking-[0.12em] text-[11px] text-base-content/50 me-2">
          {triggerLabel}
        </Text>
        <Text
          className="font-ui uppercase tracking-[0.12em] text-[11px] text-base-content flex-1"
          numberOfLines={1}
        >
          {currentLabel}
        </Text>
        <Text className="font-ui text-base-content/50 ms-1">▾</Text>
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)} title={sheetTitle}>
        <ScrollView className="max-h-96">
          {audienceOptions.map((opt) => (
            <Row
              key={opt.value}
              label={opt.label}
              summary={opt.summary}
              selected={value === opt.value}
              disabled={!optionEnabled(opt.value)}
              onPress={() => select(opt.value)}
            />
          ))}

          {circles.length > 0 ? (
            <View className="mt-1 pt-1">
              <Text className="font-ui uppercase tracking-[0.18em] text-[10px] text-base-content/40 px-5 py-2">
                {t("visibility.yourCircles")}
              </Text>
              {circles.map((c) => (
                <Row
                  key={c.id}
                  label={c.name}
                  summary={c.summary}
                  icon={<CircleAvatar circle={c} size={28} baseUrl={account?.baseUrl} />}
                  selected={value === c.id}
                  disabled={!optionEnabled(c.id)}
                  onPress={() => select(c.id)}
                />
              ))}
            </View>
          ) : null}

          {groups.length > 0 ? (
            <View className="mt-1 pt-1">
              <Text className="font-ui uppercase tracking-[0.18em] text-[10px] text-base-content/40 px-5 py-2">
                {t("visibility.yourGroups")}
              </Text>
              {groups.map((g) => (
                <Row
                  key={g.id}
                  label={g.name}
                  icon={<GroupAvatar group={g} size={28} baseUrl={account?.baseUrl} />}
                  selected={value === g.id}
                  disabled={!optionEnabled(g.id)}
                  onPress={() => select(g.id)}
                />
              ))}
            </View>
          ) : null}
        </ScrollView>
      </Sheet>
    </>
  );
}

// `icon` (optional): a circle's / group's hex avatar, shown before the text.
function Row({ label, summary, icon, selected, onPress, disabled = false }) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      android_ripple={disabled ? undefined : { color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled }}
      className={`px-5 py-3 ${icon ? "flex-row items-center" : ""} ${
        selected && !disabled ? "bg-secondary" : ""
      } ${disabled ? "opacity-35" : ""}`}
    >
      {icon ? <View className="me-3">{icon}</View> : null}
      <View className={icon ? "flex-1 min-w-0" : ""}>
      <Text
        className={`font-ui uppercase tracking-[0.14em] text-xs ${
          selected && !disabled ? "text-secondary-content" : "text-base-content"
        }`}
      >
        {label}
      </Text>
      {summary ? (
        <Text
          className={`font-ui text-xs mt-0.5 ${
            selected && !disabled ? "text-secondary-content/70" : "text-base-content/45"
          }`}
        >
          {summary}
        </Text>
      ) : null}
      </View>
    </Pressable>
  );
}
