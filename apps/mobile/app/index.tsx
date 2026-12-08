import { Redirect, type Href } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '../src/lib/auth/AuthContext';
import { useTheme } from '../src/ui/theme';

function onboardingDone(): boolean {
  if (typeof localStorage === 'undefined') return true;
  return localStorage.getItem('clubuptree:onboardingDone') === '1';
}

/** SCR-001 스플래시 → 세션·온보딩 상태에 따라 분기 */
export default function Index() {
  const { ready, session, needsProfileSetup } = useAuth();
  const theme = useTheme();

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.bg,
        }}
      >
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
      </View>
    );
  }

  if (!session) {
    return <Redirect href={(onboardingDone() ? '/login' : '/onboarding') as Href} />;
  }
  if (needsProfileSetup) {
    return <Redirect href={'/setup-profile' as Href} />;
  }
  return <Redirect href={'/start' as Href} />;
}
