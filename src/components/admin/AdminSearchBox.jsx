// Search box for the admin Posts and Users lists. Bordered (every input is),
// with a clear button. Calls onSearch with the trimmed text after a short
// pause in typing -- or right away on the keyboard's Search key / clear.

import { useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Search as SearchIcon, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useInk } from "../../lib/useInk.js";

const DEBOUNCE_MS = 350;

export function AdminSearchBox({ placeholder, onSearch }) {
  const { t } = useTranslation();
  const ink = useInk();
  const [text, setText] = useState("");
  const sent = useRef("");

  function send(value) {
    const v = value.trim();
    if (v === sent.current) return;
    sent.current = v;
    onSearch(v);
  }

  useEffect(() => {
    const timer = setTimeout(() => send(text), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View className="px-5 pt-3 pb-2">
      <View className="flex-row items-center bg-field border-2 border-base-300 px-3">
        <SearchIcon size={16} color={ink(0.45)} strokeWidth={2} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => send(text)}
          placeholder={placeholder}
          accessibilityLabel={placeholder || t("common.search")}
          placeholderTextColor={ink(0.35)}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          className="flex-1 py-2.5 px-2 font-ui text-base text-base-content"
        />
        {text.length > 0 ? (
          <Pressable
            onPress={() => {
              setText("");
              send("");
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("a11y.clearSearch")}
            android_ripple={{ color: "rgba(0,0,0,0.06)", borderless: true }}
          >
            <X size={16} color={ink(0.5)} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
