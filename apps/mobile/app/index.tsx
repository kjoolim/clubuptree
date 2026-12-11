import { Redirect, type Href } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '../src/lib/auth/AuthContext';
import { LightThemeScope, useTheme } from '../src/ui/theme';

function Splash() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.bg }}>
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
    </View>
  );
}

/** SCR-001 스플래시 → 세션 상태에 따라 분기. 로그아웃 상태는 T-080 랜딩 전까지 로그인 화면(T-010c) */
export default function Index() {
  const { ready, session, needsProfileSetup } = useAuth();

  if (!ready) {
    return (
      <LightThemeScope>
        <Splash />
      </LightThemeScope>
    );
  }

  if (!session) {
    return <Redirect href={'/login' as Href} />;
  }
  if (needsProfileSetup) {
    return <Redirect href={'/setup-profile' as Href} />;
  }
  return <Redirect href={'/start' as Href} />;
}
