// People-readable "not found" / load-failure messages for detail screens.
//
// Kowloon IDs say what they are, so a stale link to a deleted group reads
// "Group not found" instead of the server's raw "Local object not found:
// group:...". Raw server error text is never shown to people from here.
//
//   group:<id>@domain   post:<id>@domain   reply:<id>@domain
//   circle:<id>@domain  bookmark:<id>@domain  page:<id>@domain
//   @user@domain (a person)   @domain (a server)

// ID prefix -> phrasebook key under common.notFound.
const KINDS = {
  group: "group",
  post: "post",
  reply: "reply",
  circle: "circle",
  bookmark: "bookmark",
  page: "page",
  event: "event",
  user: "person",
  person: "person",
  server: "server",
};

/**
 * What kind of object an ID points at, or null if it can't be told.
 * @param {string} id
 * @returns {"group"|"post"|"reply"|"circle"|"bookmark"|"page"|"event"|"person"|"server"|null}
 */
export function objectKindFromId(id) {
  if (!id || typeof id !== "string") return null;
  let s = id.trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // leave as-is
  }
  if (s.startsWith("@")) {
    // @user@domain is a person; a bare @domain is a server.
    return s.indexOf("@", 1) > 0 ? "person" : "server";
  }
  const m = s.match(/^([a-z]+):/i);
  if (m && !/^https?$/i.test(m[1])) return KINDS[m[1].toLowerCase()] || null;
  // Web URLs: https://domain/groups/..., /users/..., etc.
  const u = s.match(/^https?:\/\/[^/]+\/([a-z]+)s?\//i);
  if (u) return KINDS[u[1].toLowerCase().replace(/s$/, "")] || null;
  return null;
}

/** True when an error means "this thing doesn't exist (any more)". */
export function isNotFoundError(e) {
  if (!e) return false;
  if (e.statusCode === 404 || e.status === 404 || e.name === "NotFoundError") return true;
  // 410 Gone: deleted/tombstoned.
  if (e.statusCode === 410 || e.status === 410) return true;
  return false;
}

/**
 * "Group not found", "Post not found", ... -- or "Not found" when the kind
 * can't be told. Pass `kind` when the screen already knows it for sure;
 * `defaultKind` is used only when the ID itself doesn't say (e.g. the post
 * screen, which also opens replies).
 */
export function notFoundMessage(t, { id, kind, defaultKind } = {}) {
  const k = kind || objectKindFromId(id) || defaultKind;
  return t(`common.notFound.${k || "generic"}`);
}

/**
 * The message to show on a detail screen when loading failed.
 *   404/410        -> "<Kind> not found"
 *   403            -> "You don't have permission to see this."
 *   network/timeout-> "Couldn't connect. Check your connection and try again."
 *   anything else  -> the screen's own fallback (never the server's raw text)
 */
export function loadErrorMessage(e, t, { id, kind, defaultKind, fallback } = {}) {
  if (isNotFoundError(e)) return notFoundMessage(t, { id, kind, defaultKind });
  if (e?.statusCode === 403 || e?.name === "AuthorizationError") return t("common.noAccess");
  if (e?.name === "NetworkError") return t("common.connectionFailed");
  return fallback || t("common.couldNotLoad");
}
