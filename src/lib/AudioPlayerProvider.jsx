// AudioPlayerProvider — one global audio player + queue (issue #83).
//
// Only one clip plays at a time: every "play audio" request goes through here,
// so tapping a new clip either plays now or queues (prompt when something's
// already playing). Renders a persistent floating bar (title + rw/prev/play/
// next/ff + close) and the play-now/add-to-queue prompt. Consume via
// useAudioBar(): { requestTrack, current, ... }.

import { Component, createContext, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Animated, LogBox, Pressable, Text, useWindowDimensions, View } from "react-native";
import { ThemedModal as Modal } from "../components/ui/ThemedModal.jsx";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Constants from "expo-constants";
import { useTranslation } from "react-i18next";
import {
  useAudioPlayer,
  useAudioPlayerStatus,
  setAudioModeAsync,
  requestNotificationPermissionsAsync,
} from "expo-audio";
import {
  ChevronRight,
  FastForward,
  Music,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react-native";
import { IS_RTL, Mirror } from "./direction.js";

// In an older dev-client build / Expo Go, expo-audio's native module can lag the
// JS and make useAudioPlayer() throw ("Received 4 arguments, but 3 was
// expected"). The provider's error boundary catches it (falls back to a no-op
// bar), so silence the dev overlay for that specific, handled error. A fresh
// build has matching native+JS and never hits this.
if (__DEV__) {
  LogBox.ignoreLogs([/Received \d+ arguments, but \d+ (was|were) expected/]);
}

// Two contexts so consumers don't re-render on every playback-position tick
// (useAudioPlayerStatus updates several times a second):
//   ActionsCtx    -- stable functions; identity never changes.
//   NowPlayingCtx -- { current, playing, queue, index }; changes only when the
//                    track / play state / queue changes, NOT on position.
// Position/duration are only needed by the bar itself, which gets them directly.
const ActionsCtx = createContext(null);
const NowPlayingCtx = createContext(null);

// { requestTrack, current, playing, ... } -- same shape as before minus the
// per-tick position/duration. Re-renders on track/play-state changes only.
export function useAudioBar() {
  const actions = useContext(ActionsCtx);
  const now = useContext(NowPlayingCtx);
  return useMemo(
    () => (actions ? { ...actions, ...now } : null),
    [actions, now]
  );
}

// Actions only -- never re-renders the consumer on playback changes.
export function useAudioActions() {
  return useContext(ActionsCtx);
}

// Stop playback + clear the queue from outside React (sign-out). Registered by
// the mounted real provider; a no-op otherwise.
let globalStop = null;
export function stopGlobalAudio() {
  try { globalStop?.(); } catch {}
}

const SEEK = 15; // seconds for rw/ff

const HANDLE_W = 40;
// The panel docks to the end edge (right; left in a mirrored interface) and
// hides by sliding toward it.
const HIDE_DIR = IS_RTL ? -1 : 1;

// Right-edge slide-out player: a small audio tab clings to the right edge; tap
// it and the full player slides out. Starts minimized (a fresh session always
// resets to the tab); the user's expand/collapse choice persists within a session.
function AudioBar({ api }) {
  const { current, playing, position, duration, queue, index, toggle, prev, next, seekBy, stop } = api;
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const panelW = Math.min(340, width - 16);
  // Start minimized to the edge tab — less jarring than popping open.
  const [expanded, setExpanded] = useState(false);
  const tx = useRef(new Animated.Value(HIDE_DIR * (panelW - HANDLE_W))).current;
  const hasCurrent = !!current;
  const hadCurrentRef = useRef(false);

  // Collapse whenever a fresh session starts (a track appears after the bar was
  // empty) — otherwise `expanded` persists from before you hit X and the next
  // clip pops the player open instead of staying a tab. Within a session
  // (next/prev/queue), the user's expand/collapse choice is preserved.
  useEffect(() => {
    if (hasCurrent && !hadCurrentRef.current) setExpanded(false);
    hadCurrentRef.current = hasCurrent;
  }, [hasCurrent]);

  useEffect(() => {
    Animated.timing(tx, {
      toValue: expanded ? 0 : HIDE_DIR * (panelW - HANDLE_W),
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [expanded, panelW, tx]);

  if (!current) return null;

  const canPrev = index > 0 || position > 3;
  const canNext = index + 1 < queue.length;
  const top = Math.max(insets.top + 20, height * 0.38);
  const pct = duration ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <Animated.View
      style={{
        position: "absolute",
        end: 0,
        top,
        width: panelW,
        flexDirection: "row",
        transform: [{ translateX: tx }],
        elevation: 8,
        shadowColor: "#000",
        shadowOpacity: 0.25,
        shadowRadius: 8,
        shadowOffset: { width: -2 * HIDE_DIR, height: 2 },
      }}
    >
      {/* Handle — the always-visible tab on the right edge. */}
      <Pressable
        onPress={() => setExpanded((e) => !e)}
        accessibilityRole="button"
        accessibilityLabel={expanded ? t("pics.audio.hidePlayer") : t("pics.audio.showPlayer")}
        accessibilityState={{ expanded }}
        style={{ width: HANDLE_W }}
        className="bg-post-media items-center justify-center"
        android_ripple={{ color: "rgba(255,255,255,0.12)" }}
      >
        {expanded ? (
          <Mirror><ChevronRight size={20} color="#FAF4E8" strokeWidth={2} /></Mirror>
        ) : (
          <Music size={20} color="#FAF4E8" strokeWidth={1.75} />
        )}
      </Pressable>

      {/* Player */}
      <View className="flex-1 bg-post-media px-3 pt-2 pb-2">
        <View className="flex-row items-center">
          <Text
            className="font-ui text-xs text-secondary-content flex-1"
            numberOfLines={1}
            accessibilityLabel={
              queue.length > 1
                ? t("pics.audio.titleWithPosition", {
                    title: current.title || t("post.audio"),
                    index: index + 1,
                    total: queue.length,
                  })
                : undefined
            }
          >
            {current.title || t("post.audio")}
            {queue.length > 1 ? `  ·  ${index + 1}/${queue.length}` : ""}
          </Text>
          <Pressable
            onPress={stop}
            hitSlop={10}
            className="ms-2"
            accessibilityRole="button"
            accessibilityLabel={t("pics.audio.stop")}
          >
            <X size={18} color="rgba(255,244,224,0.85)" strokeWidth={2} />
          </Pressable>
        </View>
        {/* Transport controls and progress stay left-to-right in a mirrored
            interface (media controls describe playback, not reading order). */}
        <View className="flex-row items-center justify-center mt-1.5" style={{ gap: 18, direction: "ltr" }}>
          <Pressable
            onPress={() => seekBy(-SEEK)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("pics.audio.rewind", { seconds: SEEK })}
          >
            <Rewind size={18} color="rgba(255,244,224,0.85)" strokeWidth={1.75} />
          </Pressable>
          <Pressable
            onPress={prev}
            hitSlop={8}
            disabled={!canPrev}
            accessibilityRole="button"
            accessibilityLabel={t("pics.audio.previous")}
            accessibilityState={{ disabled: !canPrev }}
          >
            <SkipBack size={20} color={canPrev ? "#FAF4E8" : "rgba(255,244,224,0.35)"} strokeWidth={1.75} />
          </Pressable>
          <Pressable
            onPress={toggle}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={playing ? t("post.a11y.pauseAudio") : t("post.a11y.playAudio")}
          >
            {playing ? (
              <Pause size={26} color="#FAF4E8" fill="#FAF4E8" strokeWidth={0} />
            ) : (
              <Play size={26} color="#FAF4E8" fill="#FAF4E8" strokeWidth={0} />
            )}
          </Pressable>
          <Pressable
            onPress={next}
            hitSlop={8}
            disabled={!canNext}
            accessibilityRole="button"
            accessibilityLabel={t("pics.audio.next")}
            accessibilityState={{ disabled: !canNext }}
          >
            <SkipForward size={20} color={canNext ? "#FAF4E8" : "rgba(255,244,224,0.35)"} strokeWidth={1.75} />
          </Pressable>
          <Pressable
            onPress={() => seekBy(SEEK)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("pics.audio.forward", { seconds: SEEK })}
          >
            <FastForward size={18} color="rgba(255,244,224,0.85)" strokeWidth={1.75} />
          </Pressable>
        </View>
        <View className="h-0.5 bg-black/25 mt-2" style={{ direction: "ltr" }}>
          <View className="h-0.5 bg-primary" style={{ width: `${pct}%` }} />
        </View>
      </View>
    </Animated.View>
  );
}

function RealAudioPlayerProvider({ children }) {
  const { t } = useTranslation();
  const player = useAudioPlayer();
  const status = useAudioPlayerStatus(player);
  const insets = useSafeAreaInsets();

  // Queue + index are authoritative in refs (no stale closures in callbacks);
  // a version counter forces re-render for the bar.
  const queueRef = useRef([]);
  const indexRef = useRef(-1);
  const promptRef = useRef(null); // { track } while asking play-now vs queue
  const [, bump] = useReducer((x) => x + 1, 0);

  useEffect(() => {
    // Keep playing when backgrounded / screen locked, with lock-screen controls.
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});
    // Android 13+ needs notification permission for the media notification.
    requestNotificationPermissionsAsync?.().catch(() => {});
  }, []);

  function loadAndPlay(track) {
    try {
      player.replace({ uri: track.url });
      player.play();
      // Lock-screen / notification now-playing + controls (drives the Android
      // foreground service that keeps playback alive in the background).
      player.setActiveForLockScreen?.(true, { title: track.title || t("post.audio"), artist: "Kowloon" });
    } catch {}
  }

  function setState(queue, index) {
    queueRef.current = queue;
    indexRef.current = index;
    bump();
  }

  // Auto-advance to the next queued track when one finishes.
  useEffect(() => {
    if (!status?.didJustFinish) return;
    const q = queueRef.current;
    const i = indexRef.current;
    if (i + 1 < q.length) {
      setState(q, i + 1);
      loadAndPlay(q[i + 1]);
    } else {
      try { player.pause(); } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.didJustFinish]);

  const current =
    indexRef.current >= 0 && indexRef.current < queueRef.current.length
      ? queueRef.current[indexRef.current]
      : null;
  const playing = !!status?.playing;
  const position = status?.currentTime || 0;
  const duration = status?.duration || 0;

  // ── Actions ────────────────────────────────────────────────────────────────
  function startFresh(track) {
    setState([track], 0);
    loadAndPlay(track);
  }
  function playNow(track) {
    promptRef.current = null;
    const q = queueRef.current.filter((t) => t.id !== track.id);
    const i = Math.max(indexRef.current, -1);
    const next = [...q.slice(0, i + 1), track, ...q.slice(i + 1)];
    const newIndex = next.findIndex((t) => t.id === track.id);
    setState(next, newIndex);
    loadAndPlay(track);
  }
  function enqueue(track) {
    promptRef.current = null;
    if (indexRef.current < 0) return startFresh(track);
    if (queueRef.current.some((t) => t.id === track.id)) return bump();
    setState([...queueRef.current, track], indexRef.current);
  }
  function requestTrack(track) {
    if (!track?.url) return;
    if (indexRef.current < 0) return startFresh(track);
    if (current?.id === track.id) {
      try { playing ? player.pause() : player.play(); } catch {}
      return;
    }
    promptRef.current = { track };
    bump();
  }
  function toggle() {
    try { playing ? player.pause() : player.play(); } catch {}
  }
  function next() {
    const q = queueRef.current, i = indexRef.current;
    if (i + 1 < q.length) { setState(q, i + 1); loadAndPlay(q[i + 1]); }
  }
  function prev() {
    if (position > 3) return player.seekTo(0).catch(() => {});
    const q = queueRef.current, i = indexRef.current;
    if (i > 0) { setState(q, i - 1); loadAndPlay(q[i - 1]); }
    else player.seekTo(0).catch(() => {});
  }
  function seekBy(delta) {
    const t = Math.max(0, Math.min(duration || 0, position + delta));
    player.seekTo(t).catch(() => {});
  }
  function stop() {
    try {
      player.pause();
      player.clearLockScreenControls?.();
    } catch {}
    setState([], -1);
  }

  // Latest action implementations; the stable `actions` wrappers below call
  // through this ref so their identity never changes across renders.
  const implRef = useRef(null);
  implRef.current = { requestTrack, playNow, enqueue, toggle, next, prev, seekBy, stop };
  const actions = useMemo(() => {
    const call = (name) => (...args) => implRef.current[name](...args);
    return {
      requestTrack: call("requestTrack"), playNow: call("playNow"), enqueue: call("enqueue"),
      toggle: call("toggle"), next: call("next"), prev: call("prev"),
      seekBy: call("seekBy"), stop: call("stop"),
    };
  }, []);

  useEffect(() => {
    globalStop = actions.stop;
    return () => {
      if (globalStop === actions.stop) globalStop = null;
    };
  }, [actions]);

  const queue = queueRef.current;
  const index = indexRef.current;
  const nowPlaying = useMemo(
    () => ({ current, playing, queue, index }),
    [current, playing, queue, index]
  );

  // The bar needs the per-tick position; it's rendered here, not via context.
  const api = { ...actions, ...nowPlaying, position, duration };

  const prompt = promptRef.current;

  return (
    <ActionsCtx.Provider value={actions}>
    <NowPlayingCtx.Provider value={nowPlaying}>
      {children}

      {/* Right-edge slide-out player */}
      <AudioBar api={api} />



      {/* Play now / Add to queue prompt */}
      <Modal visible={!!prompt} transparent animationType="fade" onRequestClose={() => { promptRef.current = null; bump(); }}>
        <Pressable className="flex-1 bg-black/60 justify-end" onPress={() => { promptRef.current = null; bump(); }} accessible={false}>
          <Pressable
            accessible={false}
            className="bg-base-100 px-5 pt-4"
            style={{ paddingBottom: insets.bottom + 20 }}
            onPress={() => {}}
          >
            <Text className="font-ui text-sm text-base-content/60 mb-1">{t("pics.audio.alreadyPlaying")}</Text>
            <Text className="font-ui text-base text-base-content font-bold mb-4" numberOfLines={2}>
              {prompt?.track?.title || t("post.audio")}
            </Text>
            <Pressable
              onPress={() => prompt && playNow(prompt.track)}
              className="bg-primary py-3 items-center mb-2"
              accessibilityRole="button"
              android_ripple={{ color: "rgba(255,255,255,0.12)" }}
            >
              <Text className="font-ui uppercase tracking-[0.14em] text-xs text-primary-content font-bold">{t("pics.audio.playNow")}</Text>
            </Pressable>
            <Pressable
              onPress={() => prompt && enqueue(prompt.track)}
              className="bg-base-200 py-3 items-center"
              accessibilityRole="button"
              android_ripple={{ color: "rgba(0,0,0,0.06)" }}
            >
              <Text className="font-ui uppercase tracking-[0.14em] text-xs text-base-content">{t("pics.audio.addToQueue")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </NowPlayingCtx.Provider>
    </ActionsCtx.Provider>
  );
}

// expo-audio's native module isn't available (or is a mismatched version) in
// Expo Go, where useAudioPlayer() throws at load ("received 4 arguments but
// expected 3"). Audio needs a real build for background/lock-screen anyway, so
// in Expo Go we mount a no-op bar and the app loads; the real player runs in
// dev-client and standalone builds.
// Expo Go detection is unreliable across SDK/Constants versions
// (executionEnvironment isn't always "storeClient"), so check multiple signals.
const IS_EXPO_GO =
  Constants.appOwnership === "expo" ||
  Constants.executionEnvironment === "storeClient";
const NOOP = () => {};

// Module-level constants so the stub's context values are stable too.
const STUB_ACTIONS = {
  requestTrack: NOOP,
  playNow: NOOP,
  enqueue: NOOP,
  toggle: NOOP,
  next: NOOP,
  prev: NOOP,
  seekBy: NOOP,
  stop: NOOP,
  unavailable: true,
};
const STUB_NOW = { current: null, playing: false, queue: [], index: -1 };

function StubAudioPlayerProvider({ children }) {
  return (
    <ActionsCtx.Provider value={STUB_ACTIONS}>
      <NowPlayingCtx.Provider value={STUB_NOW}>{children}</NowPlayingCtx.Provider>
    </ActionsCtx.Provider>
  );
}

// Backstop: if the real provider throws at render anyway (e.g. the expo-audio
// native module is a mismatched version), catch it and fall back to the no-op
// bar so the app still mounts instead of white-screening.
class AudioProviderBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {}
  render() {
    if (this.state.failed) {
      return <StubAudioPlayerProvider>{this.props.children}</StubAudioPlayerProvider>;
    }
    return <RealAudioPlayerProvider>{this.props.children}</RealAudioPlayerProvider>;
  }
}

export function AudioPlayerProvider({ children }) {
  if (IS_EXPO_GO) {
    return <StubAudioPlayerProvider>{children}</StubAudioPlayerProvider>;
  }
  return <AudioProviderBoundary>{children}</AudioProviderBoundary>;
}
