// Switches the interface to the active account's language preference
// (user.prefs.lang; "" = Automatic, the device language) when the account
// loads or changes. Mounted once in app/_layout.js; renders nothing.
// Changes made in Preferences apply directly (applyLanguagePref there).

import { useEffect } from "react";
import { useSelector } from "react-redux";

import { selectActiveAccount } from "../state/accountsSlice.js";
import { ensureClient, sharedInit } from "./client.js";
import { applyLanguagePref } from "./i18n.js";

export function LanguageSync() {
  const account = useSelector(selectActiveAccount);

  useEffect(() => {
    if (!account) return undefined;
    let cancelled = false;
    (async () => {
      const client = ensureClient(account);
      let user = client.auth.getUser?.();
      if (!user) {
        try {
          user = await sharedInit(client);
        } catch {
          user = null;
        }
      }
      if (cancelled || !user) return;
      applyLanguagePref(user.prefs?.lang).catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, [account?.id]);

  return null;
}
