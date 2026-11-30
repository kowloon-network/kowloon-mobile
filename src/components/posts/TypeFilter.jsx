import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";

import { PostTypeIcon } from "./PostTypeIcon.jsx";
import { POST_TYPE_NAMES } from "../../lib/postTypes.js";
import { usePostColor } from "../../lib/usePostColor.js";

export function TypeFilter({ activeTypes = [], onSetTypes }) {
  const { t } = useTranslation();
  const postColor = usePostColor();
  const isAll = !activeTypes || activeTypes.length === 0;

  function handlePress(type) {
    if (isAll) {
      // All on — solo this one type
      onSetTypes([type]);
    } else if (activeTypes.includes(type)) {
      // Remove this type; empty result wraps back to all
      const next = activeTypes.filter((t) => t !== type);
      onSetTypes(next);
    } else {
      // Add this type; if now all selected, normalize to []
      const next = [...activeTypes, type];
      onSetTypes(next.length === POST_TYPE_NAMES.length ? [] : next);
    }
  }

  return (
    <View className="flex-row items-center" style={{ gap: 16 }}>
      {POST_TYPE_NAMES.map((type) => {
        const active = isAll || activeTypes.includes(type);
        return (
          <Pressable
            key={type}
            onPress={() => handlePress(type)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t(`postTypes.${type}`)}
            accessibilityState={{ selected: !isAll && activeTypes.includes(type) }}
          >
            <PostTypeIcon
              type={type}
              size={20}
              color={active ? postColor(type) : postColor(type, 0.15)}
            />
          </Pressable>
        );
      })}
    </View>
  );
}
