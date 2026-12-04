import { Pressable, Text, View } from "react-native";

// Editorial checkbox — 24px hard-edged box, primary fill when checked.
// `label` text wraps to multiple lines (used for rule acknowledgements).
export function Checkbox({ checked, onToggle, label, disabled = false }) {
  return (
    <Pressable
      onPress={disabled ? undefined : onToggle}
      className={`flex-row items-start py-2 ${disabled ? "opacity-50" : ""}`}
      android_ripple={{ color: "rgba(0,0,0,0.05)" }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!checked, disabled }}
    >
      <View
        // The border is what makes an unticked box visible at all: the
        // 2026-07 "strip all borders" pass removed it, leaving an empty
        // box the colour of the page (sign-up rules looked like plain text).
        className={`w-6 h-6 me-3 mt-[2px] border-2 items-center justify-center ${
          checked ? "bg-primary border-primary" : "bg-base-100 border-base-content/70"
        }`}
      >
        {checked ? (
          <Text className="font-ui text-primary-content text-base leading-5">
            {"✓"}
          </Text>
        ) : null}
      </View>
      <Text className="flex-1 font-ui text-base text-base-content leading-6">
        {label}
      </Text>
    </Pressable>
  );
}
