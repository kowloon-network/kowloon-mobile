// Post type metadata — labels + colors. Each color is used for the icon tint,
// the picker underline, and the feed card accent. Colors come from the shared
// palette (@kowloon/design/tokens/palette.json) — light values here; the
// Tailwind `post-*` classes carry the dark-mode variants.
import palette from "@kowloon/design/tokens/palette.json";
import { t } from "./i18n.js";

const P = palette.light;

// Labels are getters so they read the phrasebook in the current language.
export const POST_TYPES = {
  Note: { get label() { return t("postTypes.Note"); }, color: P["post-note"] },
  Article: { get label() { return t("postTypes.Article"); }, color: P["post-article"] },
  Media: { get label() { return t("postTypes.Media"); }, color: P["post-media"] },
  Link: { get label() { return t("postTypes.Link"); }, color: P["post-link"] },
  Event: { get label() { return t("postTypes.Event"); }, color: P["post-event"] },
};

export const POST_TYPE_NAMES = ["Note", "Article", "Media", "Link", "Event"];

export const COMPOSABLE_TYPES = ["Note", "Article", "Link", "Media", "Event"];
