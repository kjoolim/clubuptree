import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';

import { AccountDeletionGate } from '../src/features/account/AccountDeletionGate';
import { AccountLinkGate } from '../src/features/account/AccountLinkGate';
import { ActiveClubBootstrap } from '../src/features/club/ActiveClubBootstrap';
import { ClubEntryGate } from '../src/features/club/ClubEntryGate';
import { InstallPromptGate } from '../src/features/install/InstallPromptGate';
import { KakaoInAppBanner } from '../src/features/install/KakaoInAppBanner';
import { DisplayPrefsSync } from '../src/features/me/DisplayPrefsSync';
import { LevelUpGate } from '../src/features/me/LevelUpGate';
import { BottomNav } from '../src/features/navigation/BottomNav';
import { shouldShowStackBottomNav } from '../src/features/navigation/activeTabFromPath';
import { AppUpdateBanner } from '../src/features/pwa/AppUpdateBanner';
import { AuthProvider } from '../src/lib/auth/AuthContext';
import '../src/lib/i18n';
import { initSentry } from '../src/lib/sentry';
import { StackBottomNavContext } from '../src/ui/StackBottomNavContext';
import { ThemeProvider, useTheme } from '../src/ui/theme';
import { fontFamily } from '../src/ui/tokens';

initSentry();

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    [fontFamily.regular]: require('../assets/fonts/Pretendard-Regular.ttf'),
    [fontFamily.semibold]: require('../assets/fonts/Pretendard-SemiBold.ttf'),
    [fontFamily.bold]: require('../assets/fonts/Pretendard-Bold.ttf'),
  });
  const [queryClient] = useState(() => new QueryClient());

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <DisplayPrefsSync />
        <AuthProvider>
          <ActiveClubBootstrap>
            <LevelUpGate />
            <RootNavigator />
          </ActiveClubBootstrap>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function RootNavigator() {
  const theme = useTheme();
  const pathname = usePathname();
  // 탭 안 스택으로 옮기면 URL·다른 PR 충돌이 커서, 공통 BottomNav를 스택 상세에만 붙인다
  const showStackTabs = shouldShowStackBottomNav(pathname);

  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <KakaoInAppBanner />
      <AppUpdateBanner />
      <InstallPromptGate />
      <AccountLinkGate />
      <AccountDeletionGate />
      <ClubEntryGate />
      <StackBottomNavContext.Provider value={showStackTabs}>
        <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
          <View style={{ flex: 1 }}>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.colors.bg },
              }}
            >
              <Stack.Screen name="index" />
              <Stack.Screen name="onboarding" />
              <Stack.Screen name="login" />
              <Stack.Screen name="auth/kakao" />
              <Stack.Screen name="account-link" />
              <Stack.Screen name="setup-profile" />
              <Stack.Screen name="start" />
              <Stack.Screen name="settings/account/index" />
              <Stack.Screen name="settings/account/cancel" />
              <Stack.Screen name="club/new" />
              <Stack.Screen name="club/invites" />
              <Stack.Screen name="club/switch" />
              <Stack.Screen name="club/members" />
              <Stack.Screen name="club/settings" />
              <Stack.Screen name="club/roster" />
              <Stack.Screen name="roster/claim/[token]" />
              <Stack.Screen name="a/[token]" />
              <Stack.Screen name="scan" />
              <Stack.Screen name="invite/[code]/index" />
              <Stack.Screen name="invite/[code]/join" />
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="+not-found" />
            </Stack>
          </View>
          {showStackTabs ? <BottomNav /> : null}
        </View>
      </StackBottomNavContext.Provider>
    </>
  );
}
