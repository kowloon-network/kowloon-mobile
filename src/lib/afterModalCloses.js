// afterModalCloses(fn) -- run fn once a closing Modal has gone.
//
// iOS refuses to present a Modal while another is still animating closed,
// so "close the menu, open the Report sheet" in one tick silently shows
// nothing on iPhone (2026-11-29 audit -- Apple requires reporting to work).
// compose.js already waited 180ms for the same reason; this is that wait,
// shared. Android doesn't need it.
import { Platform } from "react-native";

export function afterModalCloses(fn) {
  if (Platform.OS === "ios") setTimeout(fn, 350);
  else fn();
}
