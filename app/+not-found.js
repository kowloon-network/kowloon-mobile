// Catches unmatched routes.
//
// Two cases:
//   - The root path arriving mangled -- most commonly kowloon:/// on iOS in
//     the Expo dev client, where the scheme authority separator causes the
//     root path to be parsed as "//" instead of "/" and miss app/index.js.
//     That isn't a real 404: redirect to the normal entry screen once.
//   - Anything else is a real "page not found": say so, with a way out --
//     Home (the feed) when signed in, the welcome screen when signed out.
//
// Module-level flag (not a ref) so it survives component remounts -- iOS can
// fire kowloon:/// multiple times per session, remounting this component each
// time and resetting any instance-level ref.

import { useEffect } from "react";
import { View, ActivityIndicator, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import {
  selectAccounts,
  selectAccountsStatus,
} from "../src/state/accountsSlice.js";
import { Button } from "../src/components/ui/Button.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import { TabletColumns } from "../src/components/layout/TabletColumns.jsx";
import { useNavigatorReady } from "../src/lib/navigatorReady.js";

let _redirected = false;

export default function NotFound() {
  const router = useRouter();
  const { t } = useTranslation();
  const pathname = usePathname();
  const status = useSelector(selectAccountsStatus);
  const accounts = useSelector(selectAccounts);
  const navigatorReady = useNavigatorReady();
  const hydrating = status === "idle" || status === "loading";
  const signedIn = accounts.length > 0;
  // "", "/", "//", "///" -- a mangled root, not a missing page.
  const isRootish = !pathname || /^\/*$/.test(pathname);

  useEffect(() => {
    if (!isRootish || hydrating || !navigatorReady) return;
    if (_redirected) return;
    _redirected = true;
    router.replace(signedIn ? "/feed" : "/welcome");
  }, [isRootish, hydrating, navigatorReady, signedIn, router]);

  if (isRootish || hydrating) {
    return (
      <View className="flex-1 items-center justify-center bg-base-100">
        <ActivityIndicator accessibilityLabel={t("common.loading")} />
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100">
      <TabletColumns sidebar={false}>
        <View className="flex-1 justify-center px-6 pb-8">
          <Eyebrow>404</Eyebrow>
          <Heading className="text-4xl mt-2 mb-3 leading-tight">
            {t("auth.notFoundTitle")}
          </Heading>
          <Text className="font-ui text-base text-base-content/70 leading-6 mb-8">
            {t("auth.notFoundBody")}
          </Text>
          <Button
            label={signedIn ? t("auth.notFoundHome") : t("auth.notFoundWelcome")}
            onPress={() => router.replace(signedIn ? "/feed" : "/welcome")}
          />
        </View>
      </TabletColumns>
    </SafeAreaView>
  );
}
