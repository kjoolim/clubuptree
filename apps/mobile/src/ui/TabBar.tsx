import { Pressable, Text, View } from 'react-native';

import { useTheme } from './theme';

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

export function TabBar({ items, activeKey, onChange }: Props) {
  const theme = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        minHeight: theme.size.touchMin,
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
            onPress={() => onChange(item.key)}
            style={{
              flex: 1,
              minHeight: theme.size.touchMin,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                ...theme.text.caption,
                color: selected ? theme.colors.brandText : theme.colors.inkMuted,
                fontFamily: selected ? theme.text.label.fontFamily : theme.text.caption.fontFamily,
              }}
            >
              {item.label}
            </Text>
            {item.badgeCount && item.badgeCount > 0 ? (
              <View
                style={{
                  position: 'absolute',
                  top: theme.space[1],
                  right: '30%',
                  minWidth: 16,
                  height: 16,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.colors.danger,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 4,
                }}
              >
                <Text style={{ ...theme.text.caption, fontSize: 10, color: theme.colors.onBrand }}>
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
