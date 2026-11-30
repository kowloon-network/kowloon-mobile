// PostTypeSelector — the row of post types at the top of the composer.
// All five types show (icon + label); the active one is in its type color
// with a colored underline, the rest muted. Mirrors the web component.

import { Pressable, Text, View } from "react-native";

// POST_TYPES was referenced below but never imported (crashed if rendered).
import { POST_TYPE_NAMES, POST_TYPES } from "../../lib/postTypes.js";
import { PostTypeIcon } from "./PostTypeIcon.jsx";
import { useInk } from "../../lib/useInk.js";
import { usePostColor } from "../../lib/usePostColor.js";
import { useTranslation } from "react-i18next";

export function PostTypeSelector({ value, onChange }) {
  const { t } = useTranslation();
  const ink = useInk();
  const postColor = usePostColor();
  return (
    <View className="flex-row  ">
      {POST_TYPE_NAMES.map((type) => {
        const active = value === type;
        const color = postColor(type);
        return (
          <Pressable
            key={type}
            onPress={() => onChange(type)}
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            className="flex-1 items-center pt-2.5 pb-2"
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={
              active
                ? { borderBottomWidth: 3, borderBottomColor: color, marginBottom: -2 }
                : null
            }
          >
            <PostTypeIcon
              type={type}
              size={26}
              color={active ? color : ink(0.38)}
            />
            <Text
              className={`font-ui text-[10px] uppercase tracking-[0.08em] mt-1 ${
                active ? "text-base-content font-bold" : "text-base-content/40"
              }`}
            >
              {t(`postTypes.${type}`, { defaultValue: POST_TYPES[type]?.label || type })}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
