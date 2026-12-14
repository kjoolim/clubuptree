import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "./theme";

export type TabItem = {
  key: string;
  label: string;
  badgeCount?: number;
};

type Props = {
  items: TabItem[];
  activeKey: string;
  onChange: (key: string) => void;
};

/** 목업 하단 탭 — 높이 64 + 안전영역, tabLabel 13 (IMPLEMENTATION_GUIDE §4.2·§4.3) */
export function TabBar({ items, activeKey, onChange }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="하단 탭"
      style={{
        flexDirection: "row",
        // 큰 글자(T-092)에서 라벨이 잘리지 않도록 고정 height 대신 minHeight
        minHeight: theme.size.tabBar + insets.bottom,
        paddingBottom: insets.bottom,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        backgroundColor: theme.colors.surface,
      }}
    >
      {items.map((item) => {
        const selected = item.key === activeKey;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(item.key)}
            style={{
              flex: 1,
              minHeight: theme.size.touchMin,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                ...theme.text.tabLabel,
                fontFamily: selected ? theme.text.label.fontFamily : theme.text.tabLabel.fontFamily,
                // 리프레시: 선택 brand, 비선택 lineStrong(#7a8079)
                color: selected ? theme.colors.brand : theme.colors.lineStrong,
              }}
            >
              {item.label}
            </Text>
            {item.badgeCount && item.badgeCount > 0 ? (
              <View
                style={{
                  position: "absolute",
                  top: theme.space[1],
                  right: "28%",
                  minWidth: theme.space[4],
                  height: theme.space[4],
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.danger,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: theme.space[1],
                }}
              >
                <Text style={{ ...theme.text.tabLabel, color: theme.colors.onBrand }}>
                  {item.badgeCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
