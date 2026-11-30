// FeedHeader — single-line bar: view selector + contextual action (left), type
// icons and the defaults overflow menu (right). The action (Copy a circle /
// Join a group) appears only when you're reading someone else's circle or group.
// On the Discover view there are no post types to filter: a Shuffle button
// (a fresh mix, same as pull-to-refresh) takes the type icons' place.

import { Pressable, View, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { Shuffle } from "lucide-react-native";
import { useInk } from "../../lib/useInk.js";

import { FeedViewSelector } from "./FeedViewSelector.jsx";
import { FeedViewAction } from "./FeedViewAction.jsx";
import { TypeFilter } from "./TypeFilter.jsx";
import { FeedDefaultsMenu } from "./FeedDefaultsMenu.jsx";
import { useFeedSubject } from "../../lib/useFeedSubject.js";

export function FeedHeader({
  viewKey,
  onViewChange,
  activeTypes,
  onSetTypes,
  isViewDefault,
  isTypesDefault,
  onSetDefaultView,
  onSetDefaultTypes,
  onShuffle,
}) {
  // Resolve the circle/group behind the current view once, here — both the
  // selector's label fallback and the contextual action read from it.
  const { t } = useTranslation();
  const { kind, subject, isOwner } = useFeedSubject(viewKey);
  const ink = useInk();
  const isDiscover = viewKey === "discover";

  return (
    <View className="px-5 pt-2.5 pb-5">
      <View className="flex-row items-center justify-between mb-1.5">
        <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/45">
          {t("feed.currentFeedLabel")}
        </Text>
        {isDiscover ? null : (
          <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-base-content/45">
            {t("feed.postTypesLabel")}
          </Text>
        )}
      </View>
      <View className="flex-row items-center">
        <View className="flex-1 min-w-0 flex-row items-center">
          <View className="flex-shrink min-w-0">
            <FeedViewSelector
              value={viewKey}
              onChange={onViewChange}
              subject={subject}
            />
          </View>
          <View className="flex-shrink-0 ms-2">
            <FeedViewAction kind={kind} subject={subject} isOwner={isOwner} />
          </View>
        </View>
        <View className="flex-shrink-0 flex-row items-center">
          {isDiscover ? (
            <Pressable
              onPress={onShuffle}
              hitSlop={8}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-2 py-1 me-1"
              accessibilityRole="button"
              accessibilityLabel={t("discoverFeed.a11y.shuffle")}
            >
              <Shuffle size={16} color={ink(0.75)} strokeWidth={1.9} />
              <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content ms-1.5">
                {t("discoverFeed.shuffle")}
              </Text>
            </Pressable>
          ) : (
            <TypeFilter activeTypes={activeTypes} onSetTypes={onSetTypes} />
          )}
          <FeedDefaultsMenu
            isViewDefault={isViewDefault}
            isTypesDefault={isTypesDefault}
            onSetDefaultView={onSetDefaultView}
            onSetDefaultTypes={onSetDefaultTypes}
          />
        </View>
      </View>
    </View>
  );
}
