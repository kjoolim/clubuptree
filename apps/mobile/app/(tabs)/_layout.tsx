import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useNetInfo } from '../../src/lib/netinfo';
import { OfflineBanner } from '../../src/lib/outbox';
import { t } from '../../src/lib/i18n';
import { TopBar } from '../../src/ui/TopBar';
import { useTheme } from '../../src/ui/theme';

function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  const theme = useTheme();
  return (
    <Text
      style={{
        ...theme.text.caption,
        color: focused ? theme.colors.brandText : theme.colors.inkMuted,
        fontFamily: focused ? theme.text.label.fontFamily : theme.text.caption.fontFamily,
      }}
    >
      {label}
    </Text>
  );
}

export default function TabsLayout() {
  const theme = useTheme();
  const { isOffline } = useNetInfo();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }} edges={['top']}>
      <TopBar />
      <OfflineBanner visible={isOffline} />
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: theme.colors.brandText,
            tabBarInactiveTintColor: theme.colors.inkMuted,
            tabBarStyle: {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.line,
              minHeight: theme.size.touchMin + theme.space[2],
            },
            tabBarLabelStyle: {
              fontFamily: theme.text.caption.fontFamily,
              fontSize: theme.text.caption.fontSize,
            },
          }}
        >
          <Tabs.Screen
            name="home"
            options={{
              title: t('tabs.home'),
              tabBarAccessibilityLabel: t('tabs.home'),
              tabBarLabel: ({ focused }) => <TabLabel label={t('tabs.home')} focused={focused} />,
            }}
          />
          <Tabs.Screen
            name="record"
            options={{
              title: t('tabs.record'),
              tabBarAccessibilityLabel: t('tabs.record'),
              tabBarLabel: ({ focused }) => (
                <TabLabel label={t('tabs.record')} focused={focused} />
              ),
            }}
          />
          <Tabs.Screen
            name="rank"
            options={{
              title: t('tabs.rank'),
              tabBarAccessibilityLabel: t('tabs.rank'),
              tabBarLabel: ({ focused }) => <TabLabel label={t('tabs.rank')} focused={focused} />,
            }}
          />
          <Tabs.Screen
            name="club"
            options={{
              title: t('tabs.club'),
              tabBarAccessibilityLabel: t('tabs.club'),
              tabBarLabel: ({ focused }) => <TabLabel label={t('tabs.club')} focused={focused} />,
            }}
          />
        </Tabs>
      </View>
    </SafeAreaView>
  );
}
