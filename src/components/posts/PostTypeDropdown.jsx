// PostTypeDropdown — "Add New [type]" trigger + positional dropdown for the
// compose screen title bar. Replaces the horizontal icon strip.

import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ThemedModal as Modal } from "../ui/ThemedModal.jsx";
import { ChevronDown } from "lucide-react-native";

import { POST_TYPE_NAMES, POST_TYPES } from "../../lib/postTypes.js";
import { PostTypeIcon } from "./PostTypeIcon.jsx";
import { useInk } from "../../lib/useInk.js";
import { usePostColor } from "../../lib/usePostColor.js";
import { useTranslation } from "react-i18next";
import { dropdownLeft, physicalLeft } from "../../lib/direction.js";

const DROPDOWN_WIDTH = 200;

export function PostTypeDropdown({ value, onChange, prefix }) {
  const { t } = useTranslation();
  const ink = useInk();
  const postColor = usePostColor();
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });

  function openDropdown() {
    triggerRef.current?.measureInWindow((x, y, w, h) => {
      setDropPos({ top: y + h, left: dropdownLeft({ x, w, width: DROPDOWN_WIDTH, align: "start" }) });
      setOpen(true);
    });
  }

  function close() {
    setOpen(false);
  }

  function select(type) {
    onChange(type);
    close();
  }

  const typeColor = POST_TYPES[value] ? postColor(value) : "#1A1A20";

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={openDropdown}
        hitSlop={8}
        className="flex-row items-center"
        accessibilityRole="button"
        accessibilityHint={t("composer.a11y.chooseType")}
        accessibilityState={{ expanded: open }}
      >
        {/* "Add New" and the type share ONE text run, so their baselines can't
            drift — center-aligning two separate texts was off by a pixel. The
            nested type word carries EXPLICIT font styling: on Android a nested
            <Text> that overrides only `color` can fail to inherit a custom
            (non-system) fontFamily from its parent and render blank, so we pin
            family/size/weight here rather than relying on inheritance. */}
        <Text
          className="font-ui text-2xl font-bold tracking-tight text-base-content me-1"
          style={{ includeFontPadding: false }}
        >
          {prefix ? `${prefix} ` : ""}
          <Text
            style={{
              color: typeColor,
              fontFamily: "inter-regular",
              fontSize: 24,
              fontWeight: "700",
              includeFontPadding: false,
            }}
          >
            {t(`postTypes.${value}`, { defaultValue: value })}
          </Text>
        </Text>
        <ChevronDown size={22} color={ink(0.5)} strokeWidth={2.5} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="none"
        onRequestClose={close}
      >
        <Pressable className="flex-1" onPress={close}>
          <Pressable
            onPress={() => {}}
            style={{
              position: "absolute",
              top: dropPos.top,
              ...physicalLeft(dropPos.left),
              width: DROPDOWN_WIDTH,
            }}
            className="bg-base-100 border border-base-300"
          >
            {POST_TYPE_NAMES.map((type) => {
              const info = POST_TYPES[type];
              const selected = type === value;
              return (
                <Pressable
                  key={type}
                  onPress={() => select(type)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  android_ripple={{ color: "rgba(0,0,0,0.05)" }}
                  className={`flex-row items-center px-4 py-3 ${
                    selected ? "bg-secondary" : ""
                  }`}
                >
                  <PostTypeIcon
                    type={type}
                    size={15}
                    color={selected ? "#FAF4E8" : postColor(type)}
                  />
                  <Text
                    className={`font-ui uppercase tracking-[0.14em] text-xs ms-3 ${
                      selected ? "text-secondary-content" : "text-base-content"
                    }`}
                  >
                    {t(`postTypes.${type}`, { defaultValue: info.label })}
                  </Text>
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
