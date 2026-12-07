// ServerMoreMenu — kebab menu on a remote Server's profile page: block/mute
// the WHOLE server. Same positional-dropdown pattern as PostMoreMenu.jsx.
//
// Mechanism: a Blocked/Muted circle member can be a bare "@domain" entry
// (one @) as well as an individual "@user@domain" — the same shorthand
// already used for server-level Follow. addToCircle/removeFromCircle handle
// this generically; client.moderation is the cache of the account's own
// blocked/muted actor ids + domains used to show the current state.

import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, Text } from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { Ban, BellOff, MoreVertical } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useInk } from "../../lib/useInk.js";
import { dropdownLeft, physicalLeft } from "../../lib/direction.js";

const DROPDOWN_WIDTH = 220;
const ICON_SIZE = 15;
const STROKE = 1.75;
const COLOR_DANGER = "#CC272E";

export function ServerMoreMenu({ domain, client, account }) {
  const ink = useInk();
  const { t } = useTranslation();
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });
  const [state, setState] = useState({ blocked: false, muted: false });

  useEffect(() => {
    if (!client?.moderation || !domain) return;
    let cancelled = false;
    client.moderation.load().then((cache) => {
      if (cancelled) return;
      const d = domain.toLowerCase();
      setState({ blocked: cache.blockedDomains.has(d), muted: cache.mutedDomains.has(d) });
    });
    return () => { cancelled = true; };
  }, [client, domain]);

  if (!account?.id || !domain) return null;

  // account (from Redux' selectActiveAccount) is a minimal { id, username,
  // server, baseUrl, profile, addedAt } — it does NOT carry blocked/muted
  // circle ids. Those live on the auth client's cached user object instead.
  const authUser = client?.auth?.getUser?.();

  function openMenu() {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      const left = dropdownLeft({ x, w, width: DROPDOWN_WIDTH });
      setDropPos({ top: y + h + 4, left });
      setOpen(true);
    });
  }
  function close() {
    setOpen(false);
  }

  function toggleBlock() {
    close();
    const memberId = `@${domain}`;
    if (state.blocked) {
      Alert.alert(
        t("server.unblockTitle"),
        t("server.unblockBody", { domain }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.unblock"),
            style: "destructive",
            onPress: async () => {
              try {
                await client.activities.removeFromCircle({ circleId: authUser?.blocked, memberId });
                setState((s) => ({ ...s, blocked: false }));
              } catch (e) {
                Alert.alert(t("server.unblockFailed"), e?.message || t("post.pleaseTryAgain"));
              }
            },
          },
        ],
        { cancelable: true }
      );
    } else {
      Alert.alert(
        t("server.blockTitle", { domain }),
        t("server.blockBody"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.block"),
            style: "destructive",
            onPress: async () => {
              try {
                await client.activities.addToCircle({ circleId: authUser?.blocked, memberId });
                setState((s) => ({ ...s, blocked: true }));
              } catch (e) {
                Alert.alert(t("post.blockFailed"), e?.message || t("post.pleaseTryAgain"));
              }
            },
          },
        ],
        { cancelable: true }
      );
    }
  }

  function toggleMute() {
    close();
    const memberId = `@${domain}`;
    if (state.muted) {
      Alert.alert(
        t("server.unmuteTitle"),
        t("server.unmuteBody", { domain }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.unmute"),
            onPress: async () => {
              try {
                await client.activities.removeFromCircle({ circleId: authUser?.muted, memberId });
                setState((s) => ({ ...s, muted: false }));
              } catch (e) {
                Alert.alert(t("server.unmuteFailed"), e?.message || t("post.pleaseTryAgain"));
              }
            },
          },
        ],
        { cancelable: true }
      );
    } else {
      Alert.alert(
        t("server.muteTitle", { domain }),
        t("server.muteBody"),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("common.mute"),
            style: "destructive",
            onPress: async () => {
              try {
                await client.activities.addToCircle({ circleId: authUser?.muted, memberId });
                setState((s) => ({ ...s, muted: true }));
              } catch (e) {
                Alert.alert(t("post.muteFailed"), e?.message || t("post.pleaseTryAgain"));
              }
            },
          },
        ],
        { cancelable: true }
      );
    }
  }

  const items = [
    {
      key: "block",
      Icon: Ban,
      label: state.blocked ? t("server.unblockServer") : t("server.blockServer"),
      danger: !state.blocked,
      onPress: toggleBlock,
    },
    {
      key: "mute",
      Icon: BellOff,
      label: state.muted ? t("server.unmuteServer") : t("server.muteServer"),
      onPress: toggleMute,
    },
  ];

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={openMenu}
        hitSlop={8}
        android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
        accessibilityRole="button"
        accessibilityLabel={t("profile.a11y.moreOptions")}
        accessibilityState={{ expanded: open }}
      >
        <MoreVertical size={20} color={ink(0.85)} strokeWidth={STROKE} />
      </Pressable>

      <Modal visible={open} transparent animationType="none" onRequestClose={close}>
        <Pressable
          className="flex-1"
          onPress={close}
          accessible={false}
        >
          {/* Wrappers stay out of the a11y tree so they don't swallow the items. */}
          <Pressable
            onPress={() => {}}
            accessible={false}
            style={{
              position: "absolute",
              top: dropPos.top,
              ...physicalLeft(dropPos.left),
              width: DROPDOWN_WIDTH,
            }}
            className="bg-base-100 border border-base-300"
          >
            {items.map((item) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                android_ripple={{ color: "rgba(0,0,0,0.06)" }}
                accessibilityRole="menuitem"
                className="flex-row items-center px-4 py-3"
              >
                <item.Icon
                  size={ICON_SIZE}
                  color={item.danger ? COLOR_DANGER : ink(0.85)}
                  strokeWidth={STROKE}
                />
                <Text
                  className={`font-ui text-sm ms-3 ${item.danger ? "text-error" : "text-base-content"}`}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
