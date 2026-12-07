/** @type {import('tailwindcss').Config} */
// Single source of truth for the palette — shared with the web frontend.
const palette = require("@kowloon/design/tokens/palette.json");
const L = palette.light;
// Tokens that differ between light and dark are variable-driven (their runtime
// values are set by ThemeContext's vars() from this same palette). The rest are
// constant across modes, so they read straight from palette.light.
const v = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

// Muted body text (text-base-content/55 and friends, ~700 call sites) reads
// too dim in dark mode -- illegible on a laptop in daylight. Rather than touch
// every call site, text opacity modifiers are "lifted" toward full opacity by
// --ink-lift (0 in light, set per mode by ThemeContext from the same value
// useInk uses): alpha' = alpha + (1 - alpha) * lift. Faint steps gain the
// most, ordering between steps is kept, and light mode is untouched.
// Text-only (textColor) -- bg-/border-base-content tints keep plain alpha.
const liftedText = (name) => ({ opacityValue }) => {
  const a = Number(opacityValue);
  if (opacityValue === undefined || !Number.isFinite(a) || a >= 1) {
    return opacityValue === undefined
      ? `rgb(var(--color-${name}))`
      : `rgb(var(--color-${name}) / ${opacityValue})`;
  }
  return `rgb(var(--color-${name}) / calc(${a} + ${+(1 - a).toFixed(4)} * var(--ink-lift, 0)))`;
};

module.exports = {
  content: [
    "./app/**/*.{js,jsx}",
    "./src/**/*.{js,jsx}",
    "./components/**/*.{js,jsx}",
  ],
  presets: [require("nativewind/preset")],
  darkMode: "class", // toggled via colorScheme.set() from the theme pref (#33)
  theme: {
    extend: {
      colors: {
        // From the shared palette (@kowloon/design/tokens/palette.json).
        // Variable-driven tokens swap light/dark; constant tokens read light.
        base: {
          100: v("base-100"), // app background
          200: v("base-200"), // card / sheet surface
          300: v("base-300"), // hairline / placeholder
          content: v("base-content"),
        },
        // field retired (2026-09-24, see kowloon-design/components/Field.md) —
        // Field converged on an underline treatment, no fill color needed. This
        // interim alias keeps `bg-field` a valid class for the 40+ call sites
        // not yet individually revisited; it now just resolves to base-100.
        field: v("base-200"), // panels only; inputs carry their own border (2026-12-04)
        primary: { DEFAULT: L.primary, content: v("primary-content") },
        secondary: { DEFAULT: L.secondary, content: L["secondary-content"] },
        // accent now differs between light/dark (vermillion desaturates for
        // dark mode) — variable-driven, not a constant read.
        accent: { DEFAULT: v("accent"), content: L["accent-content"] },
        neutral: { DEFAULT: v("neutral"), content: L["neutral-content"] },
        success: { DEFAULT: L.success, content: L["success-content"] },
        warning: { DEFAULT: L.warning, content: L["warning-content"] },
        // error brightens to a readable red in dark mode -- variable-driven.
        error: { DEFAULT: v("error"), content: v("error-content") },
        info: { DEFAULT: L.info, content: L["info-content"] },
        // Post type accents (brighten in dark via the palette)
        post: {
          note: v("post-note"),
          article: v("post-article"),
          media: v("post-media"),
          link: v("post-link"),
          event: v("post-event"),
        },
        // Klein blue app header (constant across modes)
        header: { DEFAULT: L.header, content: L["header-content"] },
      },
      textColor: {
        base: { content: liftedText("base-content") },
      },
      fontFamily: {
        // Static chrome fonts — bundled via expo-font (see src/lib/typography.js).
        // `reading` is the editorial display serif used for headings; `ui` is
        // the sans used for labels, buttons, eyebrows. The user-selectable
        // *reading-body* font is applied via inline styles on reading surfaces
        // (post body, article view) through useTypography(), NOT these tokens.
        reading: ["lora-regular"],
        ui: ["inter-regular"],
        mono: ["monospace"],
      },
      borderRadius: {
        // Editorial = no pill shapes anywhere.
        none: "0",
        DEFAULT: "0",
      },
    },
  },
  plugins: [],
};
