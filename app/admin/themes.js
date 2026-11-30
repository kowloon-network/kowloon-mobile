// Admin themes — list all themes, set the server default, create/edit/delete.
// GET /themes is public; create/update/delete/setDefault are admin-only
// (client.themes.* handles both, same client @kowloon/client uses on web).

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, Star } from "lucide-react-native";

import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { Button } from "../../src/components/ui/Button.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useInk } from "../../src/lib/useInk.js";
import { Mirror } from "../../src/lib/direction.js";

const SWATCH_KEYS = ["base-100", "primary", "secondary", "accent", "base-content"];
// Both swatch variants share this exact width so every row's title lines up,
// regardless of whether a theme has real colors (5 stripes) or not (the
// "AUTO" placeholder box) -- previously the placeholder was 36px and the
// striped swatch was 45px (5 * 9), silently indenting every colored theme's
// title 9px further right than "System"'s. Looked like a "current theme"
// indicator; it was just a sizing mismatch.
const SWATCH_WIDTH = SWATCH_KEYS.length * 9;

function ThemeSwatches({ theme }) {
  const { t } = useTranslation();
  if (!theme.colors) {
    return (
      <View
        style={{ width: SWATCH_WIDTH, height: 36 }}
        className="items-center justify-center border border-base-300"
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Text className="font-ui text-[9px] text-base-content/40">{t("adminContent.themes.auto")}</Text>
      </View>
    );
  }
  return (
    <View
      className="flex-row"
      style={{ width: SWATCH_WIDTH, height: 36 }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {SWATCH_KEYS.map((k) => (
        <View
          key={k}
          style={{ backgroundColor: theme.colors[k] || "#888", width: 9, height: 36 }}
        />
      ))}
    </View>
  );
}

export default function AdminThemes() {
  const router = useRouter();
  const client = useActiveClient();
  const ink = useInk();
  const { t } = useTranslation();

  const [themes, setThemes] = useState([]);
  const [defaultId, setDefaultId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!client) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await client.themes.list();
        setThemes(res?.themes ?? []);
        setDefaultId(res?.defaultThemeId ?? null);
      } catch (e) {
        setError(
          e?.status === 403 || e?.statusCode === 403
            ? t("adminContent.noAccess")
            : e?.message || t("adminContent.themes.couldNotLoad")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [client, t]
  );

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function setDefault(theme) {
    if (busyId) return;
    setBusyId(theme.id);
    try {
      await client.themes.setDefault(theme.id);
      setDefaultId(theme.id);
    } catch (e) {
      Alert.alert(t("adminContent.themes.couldNotSetDefault"), e?.message || t("adminContent.tryAgain"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["left", "right"]}>
      <AppHeader back title={t("adminContent.themes.title")} />

      <View className="px-5 pt-4 pb-1">
        <Button label={t("adminContent.themes.newTheme")} onPress={() => router.push("/admin/theme/new")} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load({ isRefresh: true })} />
        }
      >
        {loading ? (
          <View className="py-20 items-center">
            <ActivityIndicator />
          </View>
        ) : error ? (
          <Text className="font-ui text-sm text-error px-5 py-6">{error}</Text>
        ) : themes.length === 0 ? (
          <View className="px-6 py-20 items-center">
            <Text className="font-ui text-base text-base-content/70 text-center">
              {t("adminContent.themes.empty")}
            </Text>
          </View>
        ) : (
          themes.map((theme) => {
            const isDefault = defaultId === theme.id;
            return (
              <Pressable
                key={theme.id}
                onPress={() =>
                  theme.isBuiltIn ? null : router.push(`/admin/theme/${encodeURIComponent(theme.id)}`)
                }
                android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                accessible={false}
                className="flex-row items-center px-5 py-3.5 border-b border-base-200"
              >
                <ThemeSwatches theme={theme} />
                <View className="flex-1 min-w-0 ms-3">
                  <View className="flex-row items-center gap-2">
                    <Text className="font-ui text-base text-base-content" numberOfLines={1}>
                      {theme.name}
                    </Text>
                    {theme.isBuiltIn ? (
                      <View className="bg-base-300 px-1.5 py-0.5">
                        <Text className="font-ui text-[9px] uppercase tracking-[0.1em] text-base-content/50">
                          {t("adminContent.themes.builtIn")}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="font-ui text-xs text-base-content/50 mt-0.5" numberOfLines={1}>
                    {theme.colorScheme}
                    {theme.description ? ` · ${theme.description}` : ""}
                  </Text>
                </View>

                {busyId === theme.id ? (
                  <ActivityIndicator size="small" />
                ) : isDefault ? (
                  <View
                    className="flex-row items-center gap-1 me-1"
                    accessible
                    accessibilityLabel={t("adminContent.a11y.isDefault", { name: theme.name })}
                  >
                    <Star size={13} color={ink(0.85)} fill={ink(0.85)} strokeWidth={1.75} />
                    <Text className="font-ui uppercase tracking-[0.12em] text-[10px] text-base-content/70">
                      {t("adminContent.themes.default")}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => setDefault(theme)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t("adminContent.a11y.setDefaultFor", { name: theme.name })}
                    className="px-3 py-1.5 border border-base-300 me-1"
                  >
                    <Text className="font-ui uppercase tracking-[0.1em] text-[10px] text-base-content/60">
                      {t("adminContent.themes.setDefault")}
                    </Text>
                  </Pressable>
                )}

                {!theme.isBuiltIn ? (
                  <Mirror><ChevronRight size={16} color={ink(0.3)} strokeWidth={1.75} /></Mirror>
                ) : null}
              </Pressable>
            );
          })
        )}

        <Text className="font-reading text-sm text-base-content/60 italic leading-6 px-5 pt-5">
          {t("adminContent.themes.footnote")}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
