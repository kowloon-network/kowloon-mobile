// Get Started — the post-registration landing.
//
// Shown once, right after a new account is created. Gives the new member a
// direct path into the server's Community feed, plus the same server-curated
// shelves as Discover so they can start saving circles / joining groups before
// they even reach the timeline. Routed here from register.js via replace(), so
// there's no back-stack to the signup form.

import { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowRight } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../src/components/ui/Button.jsx";
import { Eyebrow, Heading } from "../src/components/ui/Heading.jsx";
import { DiscoveryShelf } from "../src/components/discover/DiscoveryShelf.jsx";
import { useActiveClient } from "../src/lib/useActiveClient.js";
import { selectActiveAccount } from "../src/state/accountsSlice.js";
import { Mirror } from "../src/lib/direction.js";

export default function GetStarted() {
  const router = useRouter();
  const { t } = useTranslation();
  const client = useActiveClient();
  const account = useSelector(selectActiveAccount);
  const baseUrl = client?.http?.baseUrl;

  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      if (!client) return;
      setLoading(true);
      client.feeds
        .getDiscovery()
        .then((res) => setSections(res?.sections ?? []))
        .catch(() => setSections([]))
        .finally(() => setLoading(false));
    }, [client])
  );

  const serverName = account?.serverName || account?.server || "Kowloon";
  const enterFeed = () => router.replace("/feed");

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["top", "left", "right"]}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Hero */}
        <View className="px-6 pt-10 pb-6  ">
          <Eyebrow>{t("auth.youreIn")}</Eyebrow>
          <Heading className="text-4xl mt-2 leading-[1.05]">
            {t("auth.welcomeToServer", { server: serverName })}
          </Heading>
          <Text className="font-ui text-base text-base-content/70 mt-4 leading-6">
            {t("auth.getStartedBody")}
          </Text>
          <Pressable
            onPress={enterFeed}
            accessibilityRole="button"
            android_ripple={{ color: "rgba(255,255,255,0.15)" }}
            className="flex-row items-center justify-center bg-primary px-5 py-3.5 mt-6"
          >
            <Text className="font-ui uppercase tracking-[0.16em] text-xs text-primary-content me-2">
              {t("auth.goToFeed")}
            </Text>
            <Mirror><ArrowRight size={15} color="#FAF4E8" strokeWidth={2} /></Mirror>
          </Pressable>
        </View>

        {/* Curated shelves — same as Discover */}
        {loading ? (
          <View className="py-16 items-center">
            <ActivityIndicator accessibilityLabel={t("common.loading")} />
          </View>
        ) : sections.length > 0 ? (
          <View className="pt-7">
            {sections.map((s) => (
              <DiscoveryShelf key={s.id} section={s} baseUrl={baseUrl} />
            ))}
            <View className="px-6 pt-1">
              <Button label={t("auth.goToFeed")} onPress={enterFeed} />
            </View>
          </View>
        ) : (
          <View className="px-6 py-16 items-center">
            <Text className="font-ui text-sm text-base-content/50 text-center mb-6">
              {t("auth.nothingRecommended")}
            </Text>
            <Button label={t("auth.goToFeed")} onPress={enterFeed} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
