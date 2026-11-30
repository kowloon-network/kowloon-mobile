// Interface direction: the whole app mirrors (right-to-left) when the
// interface language is written right to left (Arabic, Hebrew, Persian,
// Urdu...). It follows the interface language, not the device and not each
// piece of text -- user-written text gets its own direction separately
// (textDirection.js).
//
// How React Native does it (checked against RN 0.86 source):
//  - I18nManager.isRTL is fixed for the life of a JS run. allowRTL/forceRTL
//    only write a native preference; the app has to reload to pick it up.
//    So syncDirection() below compares, writes and reloads once when the
//    wanted direction differs from what this run got.
//  - In right-to-left, rows run right to left, and RN swaps every left/right
//    margin, padding, position and border to start/end
//    (doLeftAndRightSwapInRTL, on by default; iOS turns it back on at every
//    launch). The app's own classes use start/end (ms-, pe-, start-0...)
//    anyway so the intent is explicit, but anything measured on screen in
//    physical pixels (measureInWindow, touch points) must not be swapped --
//    use physicalLeft()/dropdownLeft() for those.
//  - textAlign "left"/"right" on Text already mean start/end in a
//    right-to-left interface (iOS swaps them; Android aligns relative to the
//    paragraph direction).
//
// Expo SDK 57 documents RTL through the expo-localization plugin
// (extra.supportsRTL). We deliberately don't use it: its native side resets
// allowRTL/forceRTL from the DEVICE language at every launch, which would
// fight this module (an English interface on an Arabic phone would mirror,
// and an Arabic interface would reload in a loop). Android only needs
// android:supportsRtl="true" (plugins/withRtlSupport.js); iOS needs nothing,
// forceRTL works without an Arabic/Hebrew localization in the bundle.
//
// Developer preview without a translation: in a development build, the Expo
// dev menu has "Toggle right-to-left preview" (stored under AsyncStorage
// "kowloon_dir" = "rtl"). On the web preview (npm run web), set
// localStorage.kowloon_dir = "rtl" and reload, same as the web app. Both are
// ignored in release builds.

import { createElement } from "react";
import { Dimensions, I18nManager, Platform, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { reloadAppAsync } from "expo";
import { isRtlLanguage } from "@kowloon/client/locales";

const DEV_KEY = "kowloon_dir";
const RELOAD_KEY = "kowloon_dir_reload";
const IS_WEB = Platform.OS === "web";

function webDevDirection() {
  if (!__DEV__) return null;
  try {
    const v = globalThis.localStorage?.getItem(DEV_KEY);
    return v === "rtl" || v === "ltr" ? v : null;
  } catch {
    return null;
  }
}

// True when this run of the app is laid out right to left. Constant for the
// whole run (a change of direction reloads the app).
export const IS_RTL = IS_WEB ? webDevDirection() === "rtl" : !!I18nManager.isRTL;

// Whether RN is swapping left/right styles to start/end in this run.
const SWAPS =
  !IS_WEB && IS_RTL && I18nManager.getConstants?.().doLeftAndRightSwapInRTL !== false;

// Style for a directional icon (back/forward arrows, chevrons) so it points
// the other way in a right-to-left interface. undefined in left-to-right.
export const FLIP_X = IS_RTL ? { transform: [{ scaleX: -1 }] } : undefined;

// The small "next" chevron glyph drawn as text in some rows. Right-to-left
// gets the left-pointing one, pinned to left-to-right text direction so the
// text engine doesn't mirror it back.
export const FORWARD_GLYPH = IS_RTL ? "\u2039" : "\u203A";
export const FORWARD_STYLE = IS_RTL ? { writingDirection: "ltr" } : undefined;

// Wrap a directional icon so it points the other way in a right-to-left
// interface: <Mirror><ChevronRight .../></Mirror>. In left-to-right it
// renders the icon alone (no extra view), so nothing changes there. A view
// wrapper rather than a style on the icon: SVG transforms flip around the
// icon's corner on some platforms and push it out of sight.
export function Mirror({ children }) {
  return IS_RTL ? createElement(View, { style: FLIP_X }, children) : children;
}

// Position by a physical left offset (a coordinate measured on screen), which
// RN would otherwise swap to the right edge in a right-to-left interface.
export function physicalLeft(x) {
  return SWAPS ? { right: x } : { left: x };
}

// Physical left offset (window coordinates) for a dropdown `width` wide hung
// under a trigger measured at x..x+w. align "end": the menu's end edge lines
// up with the trigger's end edge (right edges in left-to-right); "start":
// start edges line up. Left-to-right results are exactly the old formulas.
export function dropdownLeft({ x, w, width, windowWidth, align = "end", margin = 8 }) {
  if (!IS_RTL) return align === "end" ? Math.max(margin, x + w - width) : x;
  return align === "end"
    ? Math.max(margin, Math.min((windowWidth ?? Dimensions.get("window").width) - margin - width, x))
    : Math.max(margin, x + w - width);
}

let lastLanguage = null;

async function devOverride() {
  if (!__DEV__) return null;
  try {
    const v = await AsyncStorage.getItem(DEV_KEY);
    return v === "rtl" || v === "ltr" ? v : null;
  } catch {
    return null;
  }
}

// Make the native direction match the interface language. Called by i18n.js
// at startup and when the language changes. Does nothing (no writes, no
// reload) when the direction already matches -- the normal case.
export function syncDirection(language) {
  lastLanguage = language;
  if (IS_WEB) {
    if (IS_RTL && typeof document !== "undefined") document.documentElement.dir = "rtl";
    return;
  }
  (async () => {
    const forced = await devOverride();
    const wantRtl = forced ? forced === "rtl" : isRtlLanguage(language);
    const want = wantRtl ? "rtl" : "ltr";
    let tried = null;
    try {
      tried = await AsyncStorage.getItem(RELOAD_KEY);
    } catch {
      // storage unavailable: still safe, see the Expo Go check below
    }
    if (wantRtl === IS_RTL) {
      if (tried) AsyncStorage.removeItem(RELOAD_KEY).catch(() => {});
      return;
    }
    // Expo Go resets these preferences itself on every project open.
    if (Constants.executionEnvironment === "storeClient") return;
    // Already reloaded once for this and native didn't take it (e.g. a build
    // without android:supportsRtl): don't reload in a loop.
    if (tried === want) return;
    I18nManager.allowRTL(wantRtl);
    I18nManager.forceRTL(wantRtl);
    I18nManager.swapLeftAndRightInRTL(true);
    try {
      await AsyncStorage.setItem(RELOAD_KEY, want);
    } catch {
      // without the guard a failed switch could loop; better not to reload
      return;
    }
    reloadAppAsync("Interface direction changed").catch(() => {});
  })();
}

// Development builds only: an entry in the Expo dev menu to flip the layout
// right to left without a translation, and back.
if (__DEV__ && !IS_WEB) {
  try {
    const { registerDevMenuItems } = require("expo-dev-client");
    registerDevMenuItems([
      {
        name: "Toggle right-to-left preview",
        callback: async () => {
          const cur = await devOverride();
          if (cur === "rtl") await AsyncStorage.removeItem(DEV_KEY);
          else await AsyncStorage.setItem(DEV_KEY, "rtl");
          syncDirection(lastLanguage);
        },
      },
    ]).catch(() => {});
  } catch {
    // no dev menu (Expo Go, tests)
  }
}
