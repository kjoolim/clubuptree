import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { claimRosterMember } from '../../../src/features/roster/api';
import { Banner } from '../../../src/ui/Banner';
import { Button } from '../../../src/ui/Button';
import { useTheme } from '../../../src/ui/theme';
import { fontFamily } from '../../../src/ui/tokens';

export default function RosterClaimRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const value = typeof token === 'string' ? token : '';
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onClaim() {
    setBusy(true);
    setError(false);
    try {
      await claimRosterMember(value);
      router.replace('/home' as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, padding: theme.space[4], justifyContent: 'center', backgroundColor: theme.colors.bg, gap: theme.space[3] }}>
      <Text style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('roster.claimTitle')}
      </Text>
      {error ? <Banner tone="danger" message={t('roster.claimInvalid')} /> : null}
      <Button label={t('roster.claim')} onPress={() => void onClaim()} loading={busy} size="lg" accessibilityLabel={t('roster.claim')} />
    </View>
  );
}
