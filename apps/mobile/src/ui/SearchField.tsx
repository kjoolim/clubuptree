import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { LineIcon } from "./LineIcon";
import { useTheme } from "./theme";

type Props = {
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  /** 접근성 라벨 (목업 Rules "규칙 검색") */
  accessibilityLabel: string;
  clearLabel: string;
  autoFocus?: boolean;
  testID?: string;
};

/** 검색창 — 포커스 시 brand 테두리 (06 SearchField, SCR-411) */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  clearLabel,
  autoFocus = false,
  testID,
}: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[2],
        // 지우기 버튼 48dp가 들어가도록 (T-092, UX-05)
        minHeight: Math.max(theme.size.buttonLg - theme.space[1], theme.size.touchMin),
        paddingLeft: theme.space[3],
        paddingRight: theme.space[1],
        borderWidth: 1.5,
        borderColor: focused ? theme.colors.brand : theme.colors.lineStrong,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        overflow: "hidden",
      }}
    >
      <LineIcon name="search" color={theme.colors.inkMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.inkMuted}
        accessibilityLabel={accessibilityLabel}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        testID={testID}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          minWidth: 0,
          ...theme.text.body,
          color: theme.colors.ink,
          paddingVertical: theme.space[3],
        }}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={() => onChangeText("")}
          hitSlop={4}
          style={{
            minWidth: theme.size.touchMin,
            minHeight: theme.size.touchMin,
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <LineIcon name="close" color={theme.colors.inkMuted} size={theme.space[4]} />
        </Pressable>
      ) : null}
    </View>
  );
}
