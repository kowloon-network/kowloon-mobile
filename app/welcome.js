// First-launch entry — no accounts yet. Three paths in:
//   - Log in to an existing account
//   - Register a new account on a server
//   - Scan an invite QR (deep-link bypass)

import { useRouter } from "expo-router";
import { View, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Heading, Eyebrow } from "../src/components/ui/Heading.jsx";
import { TabletColumns } from "../src/components/layout/TabletColumns.jsx";
import { AuthSplash } from "../src/components/auth/AuthSplash.jsx";

export default function Welcome() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <SafeAreaView className="flex-1 bg-base-100">
      <TabletColumns sidebar={false}>
      <View className="flex-1 justify-between">
        <View>
          <AuthSplash />
          <View className="px-6 pt-6">
            <Eyebrow>{t("auth.welcomeEyebrow")}</Eyebrow>
            <Heading className="text-5xl mt-3 leading-[1.05]">
              {t("auth.welcomeTitle")}
            </Heading>
            <Text className="font-ui text-base text-base-content/70 mt-4 leading-6">
              {t("auth.welcomeBody")}
            </Text>
          </View>
        </View>

        <View className="px-6 pb-8">
          <Button
            label={t("auth.logIn")}
            onPress={() => router.push("/login")}
            className="mb-3"
          />
          <Button
            label={t("auth.register")}
            variant="secondary"
            onPress={() => router.push("/register")}
            className="mb-3"
          />
          <Button
            label={t("auth.scanInviteCode")}
            variant="ghost"
            onPress={() => router.push("/scan")}
          />
        </View>
      </View>
      </TabletColumns>
    </SafeAreaView>
  );
}
