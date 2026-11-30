// CircleHeartButton — heart/like a public circle.
// Optimistic: toggles locally and fires react() in background.
// circle.userReacted seeds the initial state from the browse endpoint.

import { useState } from "react";
import { Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";

export function CircleHeartButton({ circle, client }) {
  const { t } = useTranslation();
  const [reacted, setReacted] = useState(circle?.userReacted ?? false);
  const [count, setCount] = useState(circle?.reactCount ?? 0);
  const [busy, setBusy] = useState(false);

  async function press() {
    if (busy || reacted || !client) return;
    setBusy(true);
    try {
      const res = await client.activities.react({
        postId: circle.id,
        emoji: "❤️",
        name: "heart",
      });
      if (res?.result?.status !== "already_reacted") {
        setCount((c) => c + 1);
      }
      setReacted(true);
    } catch {}
    setBusy(false);
  }

  return (
    <Pressable
      onPress={press}
      disabled={busy || reacted}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={reacted ? t("circle.a11y.hearted") : t("circle.heart")}
      accessibilityState={{ selected: reacted, disabled: busy || reacted }}
      accessibilityValue={
        count > 0 ? { text: t("circle.a11y.heartCount", { count }) } : undefined
      }
      className="flex-row items-center gap-1 py-1 px-1"
    >
      <Text
        className={`text-base leading-none ${
          reacted ? "text-error" : "text-base-content/30"
        }`}
      >
        {reacted ? "♥" : "♡"}
      </Text>
      {count > 0 ? (
        <Text className="font-ui text-xs text-base-content/40">{count}</Text>
      ) : null}
    </Pressable>
  );
}
