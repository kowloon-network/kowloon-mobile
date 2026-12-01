// PushProvider -- wires remote push into the app:
//   1. Foreground behavior (show the banner even when the app is open).
//   2. Deep-link routing when a notification is tapped (warm and cold start),
//      reusing notificationRoute() -- the same logic the notifications screen uses.
//   3. Registers the active account's push token with its server, with the
//      device's language (deviceLocale) so push text can follow it while the
//      account's language is Automatic. Re-sent on every start, account
//      switch and in-app language change.
//
// Expo Go (SDK 53+) removed remote push, and importing expo-notifications there
// THROWS at module-eval time -- which would take down the whole provider tree
// (and with it the Redux Provider, blanking the app at the splash screen). So we
// never statically import it: in Expo Go this is a pure no-op and the 60s
// foreground poll still delivers notifications. In a real dev/prod build we
// dynamically import expo-notifications (and push.js, which also imports it).
//
// Tap handling (see pushTapPlan / claimPushResponse in notifications.js):
//   - Every response is claimed once, by request identifier, in a module-level
//     Set that outlives remounts. On a cold start expo-notifications delivers
//     the same tap to BOTH the response listener and
//     getLastNotificationResponseAsync(); unclaimed, that opened the screen
//     twice. After claiming we also clear the native "last response" so a
//     later remount doesn't replay it.
//   - The tap is held as pending until accounts have hydrated (before that
//     the account list is empty, so the old code couldn't find the push's
//     account, skipped the switch, and opened it under whichever account
//     hydration then restored) and until the root navigator is mounted.
//   - If the push is for another signed-in account we switch to it with the
//     same thunk the account switcher uses, wait for activeId to change, reset
//     to /feed (as the switcher does, so no screen keeps the old account's
//     data) and then open the target once. A push for an account that isn't
//     on this device opens nothing.

import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { router, useRootNavigationState } from "expo-router";
import Constants from "expo-constants";

import {
  selectAccounts,
  selectAccountsStatus,
  selectActiveAccount,
  setActiveAndPersist,
} from "../state/accountsSlice.js";
import { useActiveClient } from "./useActiveClient.js";
import { ensureClient } from "./client.js";
import { useNavigatorReady } from "./navigatorReady.js";
import { claimPushResponse, pushTapPlan } from "./notifications.js";
import { makeAccountStorage, PUSH_TOKEN_KEY } from "./storage.js";
import i18n, { deviceLocale } from "./i18n.js";

// Expo Go reports executionEnvironment "storeClient"; dev/prod builds report
// "standalone"/"bare". appOwnership is a legacy fallback ("expo" in Expo Go).
const IS_EXPO_GO =
  Constants.executionEnvironment === "storeClient" ||
  Constants.appOwnership === "expo";

// Handled-tap keys. On globalThis so it also survives a fast refresh that
// re-evaluates this module (a plain module-level Set would be reset).
if (!globalThis.__kowloonHandledPushes) globalThis.__kowloonHandledPushes = new Set();
const handledPushes = globalThis.__kowloonHandledPushes;

export function PushProvider({ children }) {
  const account = useSelector(selectActiveAccount);
  const client = useActiveClient();
  const accounts = useSelector(selectAccounts);
  const accountsStatus = useSelector(selectAccountsStatus);
  const activeId = account?.id || null;
  const dispatch = useDispatch();

  // Both signals: the root state having a key, and expo-router's own
  // navigationRef.isReady() (the boolean its "navigate before mounting"
  // assertion checks -- see navigatorReady.js).
  const navState = useRootNavigationState();
  const navigatorReady = useNavigatorReady();
  const navReady = !!navState?.key && navigatorReady;

  // The tap waiting to be opened: { data, switched, switching }. A ref so the
  // once-registered listener can set it; `pendingTick` re-runs the effect.
  const pendingRef = useRef(null);
  const [pendingTick, setPendingTick] = useState(0);

  const onResponse = (Notifications, response) => {
    if (!response || !claimPushResponse(handledPushes, response)) return;
    try {
      Notifications.clearLastNotificationResponse?.();
    } catch {
      /* not available on this platform -- the Set still dedupes */
    }
    const data = response?.notification?.request?.content?.data;
    if (!data) return;
    pendingRef.current = { data, switched: false, switching: false };
    setPendingTick((n) => n + 1);
  };

  // Drive the pending tap forward whenever anything it depends on changes.
  useEffect(() => {
    const pending = pendingRef.current;
    if (!pending || pending.switching) return;
    const plan = pushTapPlan({
      data: pending.data,
      accountsStatus,
      accountIds: accounts.map((a) => a.id),
      activeId,
      navReady,
    });
    if (plan.kind === "wait") return;
    if (plan.kind === "default") {
      pendingRef.current = null;
      return;
    }
    if (plan.kind === "switch") {
      pending.switching = true;
      pending.switched = true;
      Promise.resolve(dispatch(setActiveAndPersist(plan.accountId)))
        .catch(() => {})
        .finally(() => {
          pending.switching = false;
          setPendingTick((n) => n + 1);
        });
      return;
    }
    // navigate
    pendingRef.current = null;
    const target = accounts.find((a) => a.id === plan.accountId);
    const nid = pending.data?.notificationId;
    if (target && nid) {
      // Same as tapping it in the notifications list: mark it read.
      try {
        ensureClient(target).notifications.markRead(nid).catch(() => {});
      } catch {
        /* best-effort */
      }
    }
    const { path } = plan;
    const switched = pending.switched;
    // Defer a tick so a just-foregrounded app (or a just-switched account)
    // finishes its commit first.
    setTimeout(() => {
      try {
        if (switched) router.replace("/feed");
        router.push(path);
      } catch {
        /* navigator vanished -- non-fatal */
      }
    }, 0);
  }, [pendingTick, accountsStatus, accounts, activeId, navReady, dispatch]);

  // Tap sources: warm taps via the listener, cold-start taps via the last
  // response. Both feed onResponse, which dedupes.
  useEffect(() => {
    if (IS_EXPO_GO) return;
    let sub;
    let cancelled = false;
    (async () => {
      const Notifications = await import("expo-notifications");
      if (cancelled) return;
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
      sub = Notifications.addNotificationResponseReceivedListener((resp) =>
        onResponse(Notifications, resp)
      );
      Notifications.getLastNotificationResponseAsync()
        .then((resp) => {
          if (!cancelled && resp) onResponse(Notifications, resp);
        })
        .catch(() => {});
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Register the active account's device token with its server. The last
  // registration is kept so a language change can re-send it without asking
  // the OS for the token (or permission) again.
  const regRef = useRef(null);
  useEffect(() => {
    if (IS_EXPO_GO || !account?.id || !client) return;
    let cancelled = false;
    regRef.current = null;
    (async () => {
      try {
        const { getPushRegistration } = await import("./push.js");
        const reg = await getPushRegistration();
        if (!reg || cancelled) return;
        await client.http.post("/push/register", { ...reg, lang: deviceLocale() });
        regRef.current = reg;
        // Remember it per account so signOutAccount can unregister it.
        await makeAccountStorage(account.id).setItem(PUSH_TOKEN_KEY, reg.token);
      } catch {
        // permission denied / no build / offline -- the poll fallback covers it
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [account?.id, client]);

  // In-app language changed (Preferences, or the account's prefs.lang
  // loading): re-send the registration so the server's copy of the device
  // language is current.
  useEffect(() => {
    if (IS_EXPO_GO || !client) return;
    const onChange = () => {
      const reg = regRef.current;
      if (!reg) return;
      client.http.post("/push/register", { ...reg, lang: deviceLocale() }).catch(() => {});
    };
    i18n.on("languageChanged", onChange);
    return () => i18n.off("languageChanged", onChange);
  }, [client]);

  return children;
}
