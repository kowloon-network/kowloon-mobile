// Preferences — a generic control panel rendered from the shared pref manifest
// (@kowloon/client). Each entry's `type` picks a control; values are read/written
// flat on user.prefs. Writes go straight to the server via updateProfile:
//   - scalar prefs merge (the Update handler dot-paths prefs.<key>)
//   - nested dotted keys (`notifications.*`, `contentWarnings.*`) are sent as
//     the WHOLE nested object, since the handler replaces e.g.
//     prefs.notifications wholesale.
// Reading typography has its own dedicated screen and is linked, not inlined.

import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  PREFS,
  PREF_GROUPS,
  getPrefValue,
  prefGroupText,
  prefText,
  prefOptionLabel,
} from "@kowloon/client";
import { languagePickerOptions } from "@kowloon/client/locales";
import { AppHeader } from "../../src/components/nav/AppHeader.jsx";
import { AudienceSelector } from "../../src/components/posts/AudienceSelector.jsx";
import { useActiveClient } from "../../src/lib/useActiveClient.js";
import { useIsAdmin } from "../../src/lib/useIsAdmin.js";
import { FORWARD_GLYPH, FORWARD_STYLE } from "../../src/lib/direction.js";
import { applyLanguagePref } from "../../src/lib/i18n.js";

export default function PreferencesScreen() {
  const client = useActiveClient();
  const router = useRouter();
  const { t } = useTranslation();
  const isAdmin = useIsAdmin();
  const [prefs, setPrefs] = useState(() => ({
    ...(client?.auth?.getUser?.()?.prefs || {}),
  }));
  // Always build the next write off the LATEST prefs, not the render snapshot.
  // Otherwise rapid successive edits (audience, then reply, then react) each use
  // a stale base and quietly revert earlier changes in the local cached user
  // the composer reads — the server writes stay correct (each is an independent
  // patch), which is why the DB looked right while the composer didn't.
  const prefsRef = useRef(prefs);

  const writePref = useCallback(
    (key, value) => {
      const prev = prefsRef.current;
      let nextPrefs;
      let payload;
      const dot = key.indexOf(".");
      if (dot > 0) {
        const head = key.slice(0, dot);
        const sub = key.slice(dot + 1);
        const nextNested = { ...(prev[head] || {}), [sub]: value };
        nextPrefs = { ...prev, [head]: nextNested };
        payload = { [head]: nextNested }; // send the whole nested object
      } else {
        nextPrefs = { ...prev, [key]: value };
        payload = { [key]: value };
      }
      prefsRef.current = nextPrefs;
      setPrefs(nextPrefs);
      // Keep the client's cached user fresh so other screens (the composer) read
      // the new value this session; the server is the source of truth on launch.
      const u = client?.auth?.getUser?.();
      if (u) u.prefs = nextPrefs;
      // Returned so a caller can wait for the write (the language picker
      // does, since switching direction reloads the app).
      return client?.activities
        ?.updateProfile?.({ updates: { prefs: payload } })
        .catch(() => {});
    },
    [client]
  );

  return (
    <SafeAreaView className="flex-1 bg-base-100" edges={["top"]}>
      <AppHeader back title={t("settings.preferences")} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        {PREF_GROUPS.map((group) => {
          const entries = PREFS.filter((p) => p.group === group.key);
          if (!entries.length) return null;
          const groupHint = prefGroupText(t, group, "hint");
          return (
            <View key={group.key} className="mt-5">
              <Text
                className="font-ui uppercase tracking-[0.14em] text-xs text-base-content/55 px-4 pb-2"
                accessibilityRole="header"
              >
                {prefGroupText(t, group, "label")}
              </Text>
              {groupHint ? (
                <Text className="font-ui text-xs text-base-content/50 px-4 pb-2">
                  {groupHint}
                </Text>
              ) : null}
              <View className="bg-field">
                {entries.map((entry) => (
                  <PrefControl
                    key={entry.key}
                    entry={entry}
                    value={getPrefValue(prefs, entry)}
                    onChange={(v) => writePref(entry.key, v)}
                    isAdmin={isAdmin}
                  />
                ))}
              </View>
            </View>
          );
        })}

        {/* Reading typography — its own screen (live preview + typeface picker). */}
        <View className="mt-5">
          <Text
            className="font-ui uppercase tracking-[0.14em] text-xs text-base-content/55 px-4 pb-2"
            accessibilityRole="header"
          >
            {t("profile.reading")}
          </Text>
          <Pressable
            onPress={() => router.push("/settings/typography")}
            android_ripple={{ color: "rgba(0,0,0,0.05)" }}
            className="bg-field px-4 py-4 flex-row items-center justify-between"
            accessibilityRole="button"
          >
            <Text className="font-ui text-base text-base-content">
              {t("settings.readingTypography")}
            </Text>
            <Text className="font-ui text-lg text-base-content/40" style={FORWARD_STYLE}>{FORWARD_GLYPH}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function PrefControl({ entry, value, onChange, isAdmin }) {
  const { t } = useTranslation();
  const label = prefText(t, entry, "label");
  const hint = prefText(t, entry, "hint");
  switch (entry.type) {
    case "toggle":
      return (
        <RowH label={label} hint={hint}>
          <Switch
            value={!!value}
            onValueChange={onChange}
            accessibilityLabel={label}
            accessibilityHint={hint}
          />
        </RowH>
      );
    case "select": {
      // Hide admin-only options from non-admins (e.g. the Admin home screen).
      const options = entry.options.filter((o) => !o.adminOnly || isAdmin);
      // Content warnings: eight short Show / Warn / Hide rows -- label on the
      // left, choices on the right, so the group stays compact.
      if (entry.group === "contentWarnings") {
        return (
          <RowH label={label} hint={hint}>
            <View className="flex-row" accessibilityRole="radiogroup" accessibilityLabel={label}>
              {options.map((o) => (
                <Pill
                  key={o.value}
                  label={prefOptionLabel(t, entry, o)}
                  active={value === o.value}
                  onPress={() => onChange(o.value)}
                  compact
                />
              ))}
            </View>
          </RowH>
        );
      }
      return (
        <RowV label={label} hint={hint}>
          <View className="flex-row flex-wrap" accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((o) => (
              <Pill
                key={o.value}
                label={prefOptionLabel(t, entry, o)}
                active={value === o.value}
                onPress={() => onChange(o.value)}
              />
            ))}
          </View>
        </RowV>
      );
    }
    case "multiselect": {
      const arr = Array.isArray(value) ? value : [];
      return (
        <RowV label={label} hint={hint}>
          <View className="flex-row flex-wrap" accessibilityLabel={label}>
            {entry.options.map((o) => {
              const active = arr.includes(o.value);
              return (
                <Pill
                  key={o.value}
                  label={prefOptionLabel(t, entry, o)}
                  active={active}
                  multi
                  onPress={() => {
                    const next = active
                      ? arr.filter((x) => x !== o.value)
                      : [...arr, o.value];
                    // Never allow an empty filter — keep at least one type.
                    if (next.length) onChange(next);
                  }}
                />
              );
            })}
          </View>
        </RowV>
      );
    }
    case "language": {
      // Hidden until a second language is switched on. Each language is
      // named in itself ("Español"). Choosing one switches the interface at
      // once; a change of direction (Arabic) reloads the app once.
      const options = languagePickerOptions(t);
      if (!options) return null;
      const current = value || "";
      return (
        <RowV label={label} hint={hint}>
          <View className="flex-row flex-wrap" accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((o) => (
              <Pill
                key={o.value || "auto"}
                label={o.label}
                active={current === o.value}
                onPress={() => {
                  if (current === o.value) return;
                  // Save first: a change of direction reloads the app, and
                  // the reloaded app reads the preference back from the
                  // server.
                  Promise.resolve(onChange(o.value))
                    .catch(() => {})
                    .then(() => applyLanguagePref(o.value))
                    .catch(() => {});
                }}
              />
            ))}
          </View>
        </RowV>
      );
    }
    case "audience":
      return (
        <View className="px-4 py-3 border-b border-base-200">
          {hint ? (
            <Text className="font-ui text-xs text-base-content/50 mb-2">
              {hint}
            </Text>
          ) : null}
          <AudienceSelector
            value={value}
            onChange={onChange}
            label={label}
            allowPrivate
          />
        </View>
      );
    default:
      return null;
  }
}

// Horizontal row: label (+hint) left, control right.
function RowH({ label, hint, children }) {
  return (
    <View className="px-4 py-3 border-b border-base-200 flex-row items-center justify-between">
      <View className="flex-1 pe-3">
        <Text className="font-ui text-base text-base-content">{label}</Text>
        {hint ? (
          <Text className="font-ui text-xs text-base-content/50 mt-0.5">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

// Vertical row: label (+hint) on top, control below.
function RowV({ label, hint, children }) {
  return (
    <View className="px-4 py-3 border-b border-base-200">
      <Text className="font-ui text-base text-base-content mb-0.5">
        {label}
      </Text>
      {hint ? (
        <Text className="font-ui text-xs text-base-content/50 mb-2">
          {hint}
        </Text>
      ) : (
        <View className="mb-2" />
      )}
      {children}
    </View>
  );
}

function Pill({ label, active, onPress, compact = false, multi = false }) {
  // Colors via inline style, not NativeWind classes: a conditional `className`
  // background doesn't reliably repaint on Android (same reason the feed filter
  // toggles icon COLOR, not a background). Inline color values always re-apply.
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.08)" }}
      className={compact ? "ms-1" : "me-2 mb-1"}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityLabel={label}
      accessibilityState={{ checked: active }}
    >
      {/* key flips with `active` so the View remounts on toggle — guarantees a
          background repaint even where in-place restyle is unreliable. */}
      <View
        key={active ? "on" : "off"}
        className={compact ? "px-2.5 py-1.5" : "px-3 py-2"}
        style={{ backgroundColor: active ? "#5588B1" : "#F4F4F4" }}
      >
        <Text
          className="font-ui text-sm"
          style={{ color: active ? "#F4F5F7" : "#1A1A20" }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}
