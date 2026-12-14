import { router, usePathname, type Href } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../lib/i18n';
import { TabIcon } from '../../ui/TabIcon';
import { useTheme } from '../../ui/theme';
import { fontFamily } from '../../ui/tokens';
import { activeTabFromPath, tabHref, type TabKey } from './activeTabFromPath';
import { useBarCounts } from './useBarCounts';

const TABS: TabKey[] = ['home', 'record', 'rank', 'club'];

/**
 * 스택 상세용 공통 하단 탭 (UX-01, T-007a).
 * Expo Tabs 밖 화면에서도 같은 탭 바로 홈·기록·랭킹·클럽으로 돌아간다.
 */
export function BottomNav() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const active = activeTabFromPath(pathname);
  const { pendingConfirmations } = useBarCounts();
  const tabBarHeight = theme.size.tabBar + insets.bottom;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t('tabs.bar')}
      style={{
        flexDirection: 'row',
        minHeight: tabBarHeight,
        paddingBottom: insets.bottom,
        paddingTop: theme.space[1],
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        backgroundColor: theme.colors.surface,
      }}
    >
      {TABS.map((key) => {
        const focused = key === active;
        const label =
          key === 'record' && pendingConfirmations > 0
            ? t('tabs.recordPending', { count: pendingConfirmations })
            : t(`tabs.${key}`);
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            onPress={() => router.replace(tabHref(key) as Href)}
            style={{
              flex: 1,
              minHeight: theme.size.touchMin,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
            }}
          >
            <TabIcon
              name={key}
              focused={focused}
              badge={key === 'record' ? pendingConfirmations : 0}
            />
            <Text
              style={{
                ...theme.text.tabLabel,
                fontFamily: focused ? fontFamily.bold : fontFamily.semibold,
                color: focused ? theme.colors.brand : theme.colors.inkMuted,
              }}
            >
              {t(`tabs.${key}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
