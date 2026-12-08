import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { checkInQr } from '../attendanceApi';

export function ScanAttendanceScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [token, setToken] = useState('');
  const [error, setError] = useState(false);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit() {
    setBusy(true);
    setError(false);
    setOk(false);
    try {
      const result = await checkInQr(token.trim());
      setOk(result.ok);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('events.scan.title')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t('events.scan.hint')}
      </Text>
      <TextInput
        accessibilityLabel={t('events.scan.token')}
        value={token}
        onChangeText={setToken}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={t('events.scan.placeholder')}
        placeholderTextColor={theme.colors.inkMuted}
        style={{
          fontFamily: fontFamily.regular,
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          padding: theme.space[3],
          minHeight: 88,
          textAlignVertical: 'top',
        }}
        multiline
      />
      {error ? <Banner tone="danger" message={t('events.scan.error')} /> : null}
      {ok ? <Banner tone="info" message={t('events.scan.ok')} /> : null}
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('events.scan.submit'),
            onPress: () => void onSubmit(),
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
