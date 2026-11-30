// BottomTabBar — the app's primary navigation, rendered by the (tabs) Tabs
// navigator (see app/(tabs)/_layout.jsx). Because it's the navigator's tab bar,
// switching tabs preserves each screen's mounted state (scroll + data) instead
// of remounting it.
//
// Six destinations: Feed · Circles · Groups · Bookmarks · Discover · Notify.
// Notify carries the unread-count badge. Search moved to the feed masthead
// (top toolbar); the user's own profile is reached from the account avatar
// in the header.

import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SafeAreaView } from "react-native-safe-area-context";
import { Home, Hexagon, Users, Bookmark, Compass, Bell } from "lucide-react-native";

import { useUnreadCount } from "../../lib/UnreadCountContext.js";
import { useInk } from "../../lib/useInk.js";
import { useIsWide } from "../layout/TabletColumns.jsx";

// Route name (file name under app/(tabs)) -> label + icon. Routes without an
// entry here (e.g. "search") stay mounted but are hidden from the bar.
// The bar is icon-only, so the label is what screen readers announce.
const META = {
  feed: { labelKey: "nav.feed", Icon: Home },
  circles: { labelKey: "nav.circles", Icon: Hexagon },
  groups: { labelKey: "nav.groups", Icon: Users },
  bookmarks: { labelKey: "nav.bookmarks", Icon: Bookmark },
  discover: { labelKey: "nav.discover", Icon: Compass },
  notifications: { labelKey: "nav.notifications", Icon: Bell },
};

const ACTIVE = "#5588B1"; // primary

export function BottomTabBar({ state, navigation }) {
  const { t } = useTranslation();
  const { count } = useUnreadCount();
  const ink = useInk();
  const wide = useIsWide();

  return (
    <SafeAreaView
      edges={["bottom"]}
      className="bg-base-100  "
      // On wide (tablet landscape) screens, match the center column: 50% wide,
      // centered (25% margin each side = the 3:6:3 center band).
      style={wide ? { marginHorizontal: "25%" } : undefined}
    >
      <View className="flex-row" accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const meta = META[route.name];
          if (!meta) return null;
          const on = state.index === index;
          const showBadge = route.name === "notifications" && count > 0;
          const { Icon } = meta;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!on && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              android_ripple={{ color: "rgba(0,0,0,0.05)" }}
              accessibilityRole="tab"
              accessibilityLabel={t(meta.labelKey)}
              accessibilityValue={
                showBadge ? { text: t("a11y.notificationCount", { count }) } : undefined
              }
              accessibilityState={{ selected: on }}
              className="flex-1 items-center justify-center py-3"
            >
              <View>
                <Icon
                  size={23}
                  color={on ? ACTIVE : ink(0.5)}
                  strokeWidth={1.75}
                />
                {showBadge ? (
                  <View className="absolute -top-1.5 -right-2 bg-accent   min-w-[16px] h-4 items-center justify-center px-1">
                    <Text className="font-ui text-[9px] font-bold text-accent-content">
                      {count > 99 ? "99+" : count}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
