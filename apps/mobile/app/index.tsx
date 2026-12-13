import { Redirect, type Href } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { useClubStore } from '../src/features/club/clubStore';
import { resolveSignedInEntryHref } from '../src/features/club/resolveSignedInEntryHref';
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

/** SCR-001 스플래시 → 세션·활성 클럽에 따라 분기. 클럽 있으면 마지막 클럽 홈(T-015a) */
export default function Index() {
  const { ready, session, needsProfileSetup } = useAuth();
  const hydrated = useClubStore((s) => s.hydrated);
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);

  if (!ready || (session && !hydrated)) {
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
  return (
    <Redirect
      href={
        resolveSignedInEntryHref({ clubCount: clubs.length, activeClubId }) as Href
      }
    />
  );
}
