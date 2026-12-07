// User menu — the dropdown opened by tapping the masthead avatar.
//
// A transparent Modal: tap the backdrop to dismiss, tap a row to navigate.
// Header doubles as a shortcut to the user's own profile. Editorial styling:
// hard edges, 2px frame, cream panel.

import { Pressable, Text, View } from "react-native";
import { ThemedModal as Modal } from "./ui/ThemedModal.jsx";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Avatar } from "./posts/Avatar.jsx";
import { useUnreadCount } from "../lib/UnreadCountContext.js";
import { useIsStaff } from "../lib/useIsAdmin.js";
import { useInk } from "../lib/useInk.js";
import {
  selectAccounts,
  selectActiveAccount,
  setActiveAndPersist,
  signOutAccount,
} from "../state/accountsSlice.js";
import { dirStyle } from "../lib/textDirection.js";
function MenuRow({ label, onPress, destructive = false, badge }) {
  const { t } = useTranslation();
  const hasBadge = typeof badge === "number" && badge > 0;
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      className="px-4 py-3.5   flex-row items-center"
      accessibilityRole="menuitem"
      accessibilityLabel={label}
      accessibilityValue={
        hasBadge ? { text: t("a11y.notificationCount", { count: badge }) } : undefined
      }
    >
      <Text
        className={`font-ui text-sm uppercase tracking-[0.14em] flex-1 ${
          destructive ? "text-error" : "text-base-content"
        }`}
      >
        {label}
      </Text>
      {hasBadge ? (
        <View className="bg-primary min-w-[20px] h-5 items-center justify-center px-1.5 ms-2">
          <Text className="font-ui text-[10px] font-bold text-primary-content">
            {badge > 99 ? "99+" : badge}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function UserMenu({ visible, onClose }) {
  const router = useRouter();
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const account = useSelector(selectActiveAccount);
  const accounts = useSelector(selectAccounts);
  const { count: unreadCount } = useUnreadCount();
  const isAdmin = useIsStaff(); // admins and moderators
  const ink = useInk();

  if (!account) return null;

  const me = {
    name: account.profile?.name || account.username,
    icon: account.profile?.icon || null,
    id: account.id,
  };

  // Close first, then navigate, so the modal isn't left mounted over the
  // destination screen.
  function go(path) {
    onClose();
    router.push(path);
  }

  async function handleSignOut() {
    onClose();
    await dispatch(signOutAccount(account.id));
    router.replace(accounts.length <= 1 ? "/welcome" : "/feed");
  }

  // Other signed-in accounts, tap to switch to.
  const others = accounts.filter((a) => a.id !== account.id);

  async function switchTo(id) {
    onClose();
    await dispatch(setActiveAndPersist(id));
    // Reset to the feed so no screen keeps the previous account's data.
    router.replace("/feed");
  }

  function addAccount() {
    onClose();
    // Login adds the account (addAccountAndPersist) without signing out the
    // current one, then returns to the feed as the new active account.
    router.push("/login");
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        className="flex-1 bg-black/40"
        onPress={onClose}
        // Not a single accessible element, or screen readers can't reach the
        // rows inside it.
        accessible={false}
      >
        <SafeAreaView edges={["top"]}>
          {/* Panel — anchored top-right under the masthead. The inner
              Pressable swallows taps so they don't reach the backdrop. */}
          <Pressable
            onPress={() => {}}
            className="self-end me-3 mt-2 w-64   bg-base-100"
            accessible={false}
            accessibilityViewIsModal
          >
            {/* Header → own profile */}
            <Pressable
              onPress={() => go(`/user/${encodeURIComponent(account.id)}`)}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center p-4"
              accessibilityRole="menuitem"
              accessibilityLabel={t("a11y.openProfile", { name: me.name })}
            >
              <Avatar actor={me} size={44} baseUrl={account.baseUrl} />
              <View className="flex-1 ms-3">
                <Text
                  className="font-ui text-base text-base-content"
                  numberOfLines={1}
                  style={dirStyle(me.name)}
                >
                  {me.name}
                </Text>
                <Text
                  className="font-ui text-xs text-base-content/50"
                  numberOfLines={1}
                >
                  {account.id}
                </Text>
              </View>
            </Pressable>

            {/* Account switcher — other signed-in accounts + add another. */}
            {others.map((a) => (
              <Pressable
                key={a.id}
                onPress={() => switchTo(a.id)}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                className="flex-row items-center px-4 py-3 border-t border-base-200"
                accessibilityRole="menuitem"
                accessibilityLabel={t("settings.a11y.switchToAccount", {
                  name: a.profile?.name || a.username,
                })}
              >
                <Avatar
                  actor={{ name: a.profile?.name || a.username, icon: a.profile?.icon }}
                  size={32}
                  baseUrl={a.baseUrl}
                />
                <View className="flex-1 ms-3 min-w-0">
                  <Text className="font-ui text-sm text-base-content" numberOfLines={1} style={dirStyle(a.profile?.name || a.username)}>
                    {a.profile?.name || a.username}
                  </Text>
                  <Text className="font-ui text-xs text-base-content/50" numberOfLines={1}>
                    {a.id}
                  </Text>
                </View>
                <Text className="font-ui uppercase tracking-[0.14em] text-[10px] text-primary ms-2">
                  {t("nav.switchAccount")}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={addAccount}
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
              className="flex-row items-center px-4 py-3 border-t border-base-200"
              accessibilityRole="menuitem"
            >
              <View className="w-8 h-8 items-center justify-center border border-base-300">
                <Plus size={16} color={ink(0.6)} strokeWidth={2} />
              </View>
              <Text className="font-ui text-sm text-base-content ms-3">
                {t("nav.addAccount")}
              </Text>
            </Pressable>

            <View className="h-2 bg-base-200" />

            <MenuRow
              label={t("nav.myProfile")}
              onPress={() => go(`/user/${encodeURIComponent(account.id)}`)}
            />
            <MenuRow
              label={t("nav.notifications")}
              onPress={() => go("/notifications")}
              badge={unreadCount}
            />
            <MenuRow label={t("nav.discover")} onPress={() => go("/feed?view=discover")} />
            <MenuRow label={t("nav.search")} onPress={() => go("/search")} />
            <MenuRow label={t("nav.circles")} onPress={() => go("/circles")} />
            <MenuRow label={t("nav.groups")} onPress={() => go("/groups")} />
            {isAdmin ? (
              <MenuRow label={t("nav.serverAdmin")} onPress={() => go("/admin")} />
            ) : null}
            <MenuRow label={t("nav.settings")} onPress={() => go("/settings")} />
            <MenuRow
              label={t("nav.logout")}
              destructive
              onPress={handleSignOut}
            />
          </Pressable>
        </SafeAreaView>
      </Pressable>
    </Modal>
  );
}
