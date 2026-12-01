// Text for the app comes from the shared phrasebook in @kowloon/client, the
// same catalog the web app uses. Import this module once (app/_layout.js)
// before anything renders; components then use useTranslation() from
// react-i18next, or `t` from here outside React.
//
// The device language comes from Intl (built into Hermes), so no native
// module is needed. Languages without a translation fall back to English.

import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  i18nOptions,
  LANGUAGES,
  DEFAULT_LANGUAGE,
  chosenLanguage,
  switchLanguage,
} from "@kowloon/client/locales";
import { syncDirection } from "./direction.js";

// The last language preference applied on this device (prefs.lang of the
// active account; "" = Automatic), so the next launch opens in it -- and in
// its direction -- before the account has loaded.
const LANG_KEY = "kowloon_lang";

// The device's locale tag as Intl reports it ("es-MX"), or "" if unknown.
// Sent unfiltered with the push registration: the server picks push text
// from ITS enabled languages, which may include ones this build lacks.
export function deviceLocale() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || "";
  } catch {
    return "";
  }
}

export function deviceLanguage() {
  const base = deviceLocale().split("-")[0].toLowerCase();
  if (base && LANGUAGES.some((l) => l.code === base)) return base;
  return DEFAULT_LANGUAGE;
}

let ready = Promise.resolve();

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    ...i18nOptions,
    lng: DEFAULT_LANGUAGE,
    react: { useSuspense: false },
  });
  // Only English is bundled in memory up front; the language to use (saved
  // preference, else the device's) loads its catalog first. Then the layout
  // mirrors for right-to-left interface languages (direction.js).
  ready = (async () => {
    let pref = "";
    try {
      pref = (await AsyncStorage.getItem(LANG_KEY)) || "";
    } catch {
      // storage unavailable: follow the device
    }
    try {
      await switchLanguage(i18n, chosenLanguage(pref) || deviceLanguage());
    } catch {
      // catalog failed to load: stay in English
    }
  })().finally(() => {
    syncDirection(i18n.language);
    i18n.on("languageChanged", syncDirection);
  });
}

// Apply an account's language preference (prefs.lang: a code, or "" =
// Automatic). Called when the active account loads (LanguageSync.js) and
// when it's changed in Preferences. A change of direction reloads the app
// once (direction.js).
export async function applyLanguagePref(pref) {
  await ready;
  const value = pref || "";
  try {
    // Awaited: a change of direction reloads the app right after this.
    await AsyncStorage.setItem(LANG_KEY, value);
  } catch {
    // storage unavailable: the preference still applies for this run
  }
  await switchLanguage(i18n, chosenLanguage(value) || deviceLanguage());
}

export const t = (...args) => i18n.t(...args);
export default i18n;
