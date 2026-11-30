// Relative times and durations in the reader's language. Wraps the shared
// @kowloon/client helpers with this app's i18next instance.
import i18n from "./i18n.js";
import { timeAgo as baseTimeAgo, formatDuration as baseFormatDuration } from "@kowloon/client";

const opts = () => ({ t: i18n.t.bind(i18n), locale: i18n.resolvedLanguage || i18n.language });

// style: "compact" ("5m") for display, "long" ("5 minutes ago") for screen readers.
export const timeAgo = (input, style = "compact") => baseTimeAgo(input, { ...opts(), style });
export const formatDuration = (seconds) => baseFormatDuration(seconds, opts());
