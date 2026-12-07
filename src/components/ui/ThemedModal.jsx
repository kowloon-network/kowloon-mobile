// ThemedModal -- drop-in replacement for React Native's <Modal> that re-applies
// the light/dark theme token variables inside the modal.
//
// The theme tokens (bg-base-100, text-base-content, ...) are CSS variables set
// by vars() on a wrapper View in app/_layout.js. A Modal renders its content
// outside that wrapper (a separate native window, or a portal to <body> on
// web), so the variables don't reach it and every popup fell back to the
// light defaults in dark mode. Re-applying THEME_VARS on a full-size View as
// the modal's first child fixes it for every menu, sheet and dialog.
//
// Use exactly like Modal: `import { ThemedModal as Modal } from ".../ThemedModal.jsx"`.

import { Modal, View } from "react-native";
import { useColorScheme } from "nativewind";
import { THEME_VARS } from "../../lib/ThemeContext.jsx";

export function ThemedModal({ children, ...props }) {
  const { colorScheme } = useColorScheme();
  const themeVars = colorScheme === "dark" ? THEME_VARS.dark : THEME_VARS.light;
  return (
    <Modal {...props}>
      <View style={[{ flex: 1 }, themeVars]}>{children}</View>
    </Modal>
  );
}

export default ThemedModal;
