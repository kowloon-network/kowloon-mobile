// useInk (#33) — theme-aware foreground "ink" color for places that can't use a
// Tailwind class: lucide icon `color=` props, inline border/text styles, etc.
// Returns a function so callers keep their opacity: ink(0.45) -> the base-content
// color at 45% for the current color scheme. Replaces hardcoded
// rgba(26,26,32,a) tints, which stayed dark (illegible) in dark mode.
import { useColorScheme } from "nativewind";

const LIGHT_RGB = "26,26,32"; // #1A1A20
const DARK_RGB = "233,233,236"; // #E9E9EC
const LIGHT_BG = [255, 255, 255]; // base-100 light
const DARK_BG = [22, 23, 29]; // base-100 dark

// Dark-mode muted lift, shared with the text-base-content/NN classes (see
// liftedText in tailwind.config.js; ThemeContext sets --ink-lift from this).
// alpha' = alpha + (1 - alpha) * lift -- muted ink reads a notch brighter on
// dark without flattening the hierarchy. Light mode is unchanged.
export const INK_LIFT = { light: 0, dark: 0.25 };
const lift = (alpha, scheme) => {
  const k = INK_LIFT[scheme === "dark" ? "dark" : "light"];
  return alpha >= 1 ? alpha : alpha + (1 - alpha) * k;
};

export function useInk() {
  const { colorScheme } = useColorScheme();
  const rgb = colorScheme === "dark" ? DARK_RGB : LIGHT_RGB;
  return (alpha = 1) => `rgba(${rgb},${lift(alpha, colorScheme)})`;
}

// useSolidInk — same ink color, pre-blended to an OPAQUE hex over base-100
// instead of returned as an alpha-carrying rgba(). For props like Image's
// tintColor, which (on at least Android) multiply the tint's own alpha
// against the source image's per-pixel alpha rather than compositing it
// like a View/Text color would -- an icon PNG's already-antialiased edges
// tinted with, say, ink(0.6) compound into a much fainter render than a
// solid 60%-equivalent gray, to the point of reading as nearly blank.
export function useSolidInk() {
  const { colorScheme } = useColorScheme();
  const fg = (colorScheme === "dark" ? DARK_RGB : LIGHT_RGB).split(",").map(Number);
  const bg = colorScheme === "dark" ? DARK_BG : LIGHT_BG;
  return (alpha = 1) => {
    alpha = lift(alpha, colorScheme);
    const [r, g, b] = fg.map((f, i) => Math.round(alpha * f + (1 - alpha) * bg[i]));
    return `rgb(${r},${g},${b})`;
  };
}
