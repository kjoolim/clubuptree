import { Tabs } from "expo-router";
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { t } from "../../src/lib/i18n";
import { OfflineBanner } from "../../src/lib/outbox";
import { useOutboxSync } from "../../src/features/sync/appOutbox";
import { TopBar } from "../../src/ui/TopBar";
import { useTheme } from "../../src/ui/theme";

function TabIcon({ name, focused }: { name: "home" | "record" | "rank" | "club"; focused: boolean }) {
  const theme = useTheme();
  const color = focused ? theme.colors.brand : theme.colors.inkMuted;
  const glyphs = { home: "⌂", record: "✎", rank: "♛", club: "☺" } as const;
  return (
    <Text style={{ fontSize: 22, lineHeight: 24, color }} accessibilityElementsHidden>
      {glyphs[name]}
    </Text>
  );
}

function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  const theme = useTheme();
  return (
    <Text
      style={{
        ...theme.text.tabLabel,
        fontFamily: focused ? theme.text.label.fontFamily : theme.text.tabLabel.fontFamily,
        color: focused ? theme.colors.brand : theme.colors.inkMuted,
        marginTop: 2,
      }}
    >
      {label}
    </Text>
  );
}

export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = theme.size.tabBar + insets.bottom;
  const { isOnline, failedCount } = useOutboxSync();

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.colors.surface }}>
        <TopBar />
      </View>
      <OfflineBanner visible={!isOnline} failedCount={failedCount} />
      <View style={{ flex: 1 }}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: theme.colors.brand,
            tabBarInactiveTintColor: theme.colors.inkMuted,
            tabBarStyle: {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.line,
              height: tabBarHeight,
              paddingBottom: insets.bottom,
              paddingTop: theme.space[1],
            },
            tabBarItemStyle: {
              minHeight: theme.size.touchMin,
            },
          }}
        >
          <Tabs.Screen
            name="home"
            options={{
              title: t("tabs.home"),
              tabBarAccessibilityLabel: t("tabs.home"),
              tabBarIcon: ({ focused }) => <TabIcon name="home" focused={focused} />,
              tabBarLabel: ({ focused }) => <TabLabel label={t("tabs.home")} focused={focused} />,
            }}
          />
          <Tabs.Screen
            name="record"
            options={{
              title: t("tabs.record"),
              tabBarAccessibilityLabel: t("tabs.record"),
              tabBarIcon: ({ focused }) => <TabIcon name="record" focused={focused} />,
              tabBarLabel: ({ focused }) => (
                <TabLabel label={t("tabs.record")} focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="rank"
            options={{
              title: t("tabs.rank"),
              tabBarAccessibilityLabel: t("tabs.rank"),
              tabBarIcon: ({ focused }) => <TabIcon name="rank" focused={focused} />,
              tabBarLabel: ({ focused }) => <TabLabel label={t("tabs.rank")} focused={focused} />,
            }}
          />
          <Tabs.Screen
            name="club"
            options={{
              title: t("tabs.club"),
              tabBarAccessibilityLabel: t("tabs.club"),
              tabBarIcon: ({ focused }) => <TabIcon name="club" focused={focused} />,
              tabBarLabel: ({ focused }) => <TabLabel label={t("tabs.club")} focused={focused} />,
            }}
          />
        </Tabs>
      </View>
    </View>
  );
}
