// Text for the app comes from the shared phrasebook in @kowloon/client, the
// same catalog the web app uses. Import this module once (app/_layout.js)
// before anything renders; components then use useTranslation() from
// react-i18next, or `t` from here outside React.
//
// The device language comes from Intl (built into Hermes), so no native
// module is needed. Languages without a translation fall back to English.

import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { i18nOptions, LANGUAGES, DEFAULT_LANGUAGE } from "@kowloon/client/locales";
import { syncDirection } from "./direction.js";

function deviceLanguage() {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale || "";
    const base = locale.split("-")[0].toLowerCase();
    if (LANGUAGES.some((l) => l.code === base)) return base;
  } catch {
    // fall through
  }
  return DEFAULT_LANGUAGE;
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    ...i18nOptions,
    lng: deviceLanguage(),
    react: { useSuspense: false },
  });
  // The layout mirrors for right-to-left interface languages (direction.js).
  syncDirection(i18n.language);
  i18n.on("languageChanged", syncDirection);
}

export const t = (...args) => i18n.t(...args);
export default i18n;
