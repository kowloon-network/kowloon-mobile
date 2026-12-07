// AudioAttachment — a play row for an audio attachment. Playback goes through
// the one global audio bar (issue #83), so only one clip plays at a time and it
// gets the persistent controls + queue. Tapping loads/toggles it in the bar.

import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useAudioBar } from "../../lib/AudioPlayerProvider.jsx";
import { dirStyle } from "../../lib/textDirection.js";
import { formatDuration } from "../../lib/formatDuration.js";
export function AudioAttachment({ att }) {
  const { t } = useTranslation();
  const audio = useAudioBar();
  const title = att.name || t("post.audio");
  const id = att.id || att.url;
  const isCurrent = audio?.current?.id === id;
  const playing = isCurrent && audio?.playing;
  const length = formatDuration(att.duration);

  return (
    <View className="bg-base-200 mb-2">
      <Pressable
        onPress={() =>
          audio?.requestTrack({ id, url: att.url, title })
        }
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        accessibilityRole="button"
        accessibilityLabel={playing ? t("post.a11y.pause", { title }) : t("post.a11y.play", { title })}
        className="flex-row items-center px-3 py-3"
      >
        <Text className="font-ui text-lg text-base-content w-7">
          {playing ? "⏸" : "▶"}
        </Text>
        <Text className="font-ui text-sm text-base-content flex-1 mx-2" numberOfLines={1} style={dirStyle(title)}>
          {title}
        </Text>
        {isCurrent ? (
          <Text className="font-ui text-[9px] uppercase tracking-[0.14em] text-primary">
            {t("post.inPlayer")}
          </Text>
        ) : length ? (
          <Text className="font-ui text-xs text-base-content/60" style={{ fontVariant: ["tabular-nums"] }}>
            {length}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}
