// AdminThemeForm — create/edit a server theme. Mirrors the web admin theme
// editor (frontend/src/pages/admin/AdminThemesPage.jsx): same plain-language
// grouped labels, same "Start From" Light/Dark presets, same behavior of
// prefilling a new theme from the site's Light theme instead of blank fields.

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ColorField } from "./ColorField.jsx";
import { SegmentedControl } from "../ui/SegmentedControl.jsx";
import { useKeyboardInset } from "../../lib/useKeyboardInset.js";
import { useInk } from "../../lib/useInk.js";

const SCHEME_OPTIONS = ["light", "dark", "system"];

// Labels and hints come from the phrasebook (adminContent.themes.*), shared
// with the web theme editor.
const TOKEN_GROUPS = [
  {
    id: "base",
    tokens: ["base-100", "base-200", "base-300", "base-content"],
  },
  { id: "primary", tokens: ["primary", "primary-content"] },
  { id: "secondary", tokens: ["secondary", "secondary-content"] },
  { id: "accent", tokens: ["accent", "accent-content"] },
  { id: "neutral", tokens: ["neutral", "neutral-content"] },
  {
    id: "status",
    tokens: [
      "info", "info-content", "success", "success-content",
      "warning", "warning-content", "error", "error-content",
    ],
  },
];
// "base-content" -> "baseContent", "base-100" -> "base100"
const tokenKey = (token) => token.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());

const COLOR_TOKENS = TOKEN_GROUPS.flatMap((g) => g.tokens);

const POST_COLOR_KEYS = ["note", "article", "media", "link", "event"];

const BLANK_COLORS = Object.fromEntries(COLOR_TOKENS.map((t) => [t, ""]));
const BLANK_POST_COLORS = Object.fromEntries(POST_COLOR_KEYS.map((k) => [k, "#888888"]));

function FieldLabel({ children }) {
  return (
    <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55 mb-1.5">
      {children}
    </Text>
  );
}

export function AdminThemeForm({
  mode = "create",
  initialValues = null,
  presets = null, // { light: theme, dark: theme } -- the built-in themes
  submitting = false,
  error = null,
  onSubmit,
  onCancel,
}) {
  const { keyboardInset } = useKeyboardInset();
  const insets = useSafeAreaInsets();
  const ink = useInk();
  const { t } = useTranslation();
  const isEdit = mode === "edit";
  const lightPreset = presets?.light;
  const darkPreset = presets?.dark;

  const [id, setId] = useState(initialValues?.id || "");
  const [name, setName] = useState(initialValues?.name || "");
  const [description, setDescription] = useState(initialValues?.description || "");
  const [colorScheme, setColorScheme] = useState(
    initialValues?.colorScheme || "light"
  );
  const [colors, setColors] = useState({
    ...BLANK_COLORS,
    ...(initialValues?.colors ?? lightPreset?.colors ?? {}),
  });
  const [postColors, setPostColors] = useState({
    ...BLANK_POST_COLORS,
    ...(initialValues?.postColors ?? lightPreset?.postColors ?? {}),
  });

  const setColor = (key, val) => setColors((c) => ({ ...c, [key]: val }));
  const setPostColor = (key, val) => setPostColors((c) => ({ ...c, [key]: val }));

  function applyPreset(preset, scheme) {
    if (!preset) return;
    setColorScheme(scheme);
    setColors({ ...BLANK_COLORS, ...(preset.colors ?? {}) });
    setPostColors({ ...BLANK_POST_COLORS, ...(preset.postColors ?? {}) });
  }

  function handleSave() {
    if (submitting) return;
    onSubmit?.({
      id: isEdit ? initialValues.id : id.trim().toLowerCase().replace(/\s+/g, "-"),
      name: name.trim(),
      description: description.trim(),
      colorScheme,
      colors,
      postColors,
    });
  }

  const canSave = (isEdit || !!id.trim()) && !!name.trim() && !submitting;

  return (
    <View className="flex-1">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 20 + keyboardInset, gap: 20 }}
      >
        {(lightPreset || darkPreset) && (
          <View className="gap-2">
            <FieldLabel>{t("adminContent.field.startFrom")}</FieldLabel>
            <View className="flex-row gap-2">
              {lightPreset ? (
                <Pressable
                  onPress={() => applyPreset(lightPreset, "light")}
                  accessibilityRole="button"
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  className="px-4 py-2 border border-base-300"
                >
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
                    {t("adminContent.themes.lightTheme")}
                  </Text>
                </Pressable>
              ) : null}
              {darkPreset ? (
                <Pressable
                  onPress={() => applyPreset(darkPreset, "dark")}
                  accessibilityRole="button"
                  android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                  className="px-4 py-2 border border-base-300"
                >
                  <Text className="font-ui uppercase tracking-[0.14em] text-[11px] text-base-content">
                    {t("adminContent.themes.darkTheme")}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text className="font-reading text-xs text-base-content/40 italic">
              {t("adminContent.themes.presetHint")}
            </Text>
          </View>
        )}

        {!isEdit ? (
          <View>
            <FieldLabel>{t("adminContent.field.id")}</FieldLabel>
            <TextInput
              value={id}
              onChangeText={(v) => setId(v.toLowerCase().replace(/\s+/g, "-"))}
              placeholder={t("adminContent.placeholder.themeId")}
              accessibilityLabel={t("adminContent.field.id")}
              placeholderTextColor={ink(0.3)}
              autoCapitalize="none"
              autoCorrect={false}
              className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-mono text-sm text-base-content"
            />
          </View>
        ) : null}

        <View>
          <FieldLabel>{t("adminContent.field.name")}</FieldLabel>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t("adminContent.placeholder.themeName")}
            accessibilityLabel={t("adminContent.field.name")}
            placeholderTextColor={ink(0.35)}
            className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
          />
        </View>

        <View>
          <FieldLabel>{t("adminContent.field.description")}</FieldLabel>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={t("adminContent.placeholder.optional")}
            accessibilityLabel={t("adminContent.field.description")}
            placeholderTextColor={ink(0.35)}
            className="bg-base-100 border-2 border-base-300 px-3 py-2.5 font-ui text-base text-base-content"
          />
        </View>

        <View>
          <FieldLabel>{t("adminContent.field.colorScheme")}</FieldLabel>
          <SegmentedControl
            options={SCHEME_OPTIONS.map((v) => ({ value: v, label: t(`adminContent.themes.scheme.${v}`) }))}
            value={colorScheme}
            onChange={setColorScheme}
          />
        </View>

        {colorScheme !== "system" ? (
          <>
            <View className="gap-5">
              <Text
                accessibilityRole="header"
                className="font-ui text-lg text-base-content border-b border-base-300 pb-1"
              >
                {t("adminContent.themes.uiColors")}
              </Text>
              {TOKEN_GROUPS.map((group) => (
                <View key={group.id} className="gap-2.5">
                  <Text
                    accessibilityRole="header"
                    className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/50"
                  >
                    {t(`adminContent.themes.group.${group.id}`)}
                  </Text>
                  <View className="flex-row flex-wrap gap-3">
                    {group.tokens.map((token) => (
                      <ColorField
                        key={token}
                        token={token}
                        label={t(`adminContent.themes.token.${tokenKey(token)}.label`)}
                        hint={t(`adminContent.themes.token.${tokenKey(token)}.hint`)}
                        value={colors[token] ?? ""}
                        onChange={(v) => setColor(token, v)}
                      />
                    ))}
                  </View>
                </View>
              ))}
            </View>

            <View className="gap-1">
              <Text
                accessibilityRole="header"
                className="font-ui text-lg text-base-content border-b border-base-300 pb-1"
              >
                {t("adminContent.themes.postTypeColors")}
              </Text>
              <Text className="font-reading text-xs text-base-content/40 italic mb-1">
                {t("adminContent.themes.postTypeColorsHint")}
              </Text>
              <View className="flex-row flex-wrap gap-3">
                {POST_COLOR_KEYS.map((key) => (
                  <ColorField
                    key={key}
                    token={key}
                    label={t(`adminContent.themes.postColor.${key}`)}
                    value={postColors[key] ?? ""}
                    onChange={(v) => setPostColor(key, v)}
                  />
                ))}
              </View>
            </View>
          </>
        ) : null}

        {error ? <Text className="font-ui text-xs text-error">{error}</Text> : null}
      </ScrollView>

      <View
        className="flex-row items-center justify-end px-5 pt-3 border-t border-base-200"
        style={{ paddingBottom: (keyboardInset > 0 ? 0 : insets.bottom) + 12 }}
      >
        <Pressable
          onPress={onCancel}
          hitSlop={6}
          accessibilityRole="button"
          className="px-4 py-2.5 me-2"
        >
          <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-base-content/55">
            {t("common.cancel")}
          </Text>
        </Pressable>
        <Pressable
          onPress={handleSave}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityLabel={isEdit ? t("common.save") : t("common.create")}
          accessibilityState={{ disabled: !canSave, busy: submitting }}
          android_ripple={{ color: "rgba(0,0,0,0.08)" }}
          className={`px-5 py-2.5 bg-primary ${canSave ? "" : "opacity-40"}`}
        >
          {submitting ? (
            <ActivityIndicator size="small" color="#FAF4E8" />
          ) : (
            <Text className="font-ui uppercase tracking-[0.16em] text-[11px] text-primary-content">
              {isEdit ? t("common.save") : t("common.create")}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}
