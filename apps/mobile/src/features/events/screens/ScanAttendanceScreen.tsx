import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { qrScanner } from '../../../lib/platform/qrScanner';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { checkInQr } from '../attendanceApi';

/** SCR-405 QR 출석 스캔 — 카메라(어댑터) + 붙여넣기 (T-022a, FR-A09, FLOW-03) */
export function ScanAttendanceScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [token, setToken] = useState('');
  const [error, setError] = useState(false);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    setOk(false);
    setScanHint(null);
    try {
      const result = await checkInQr(trimmed);
      setOk(result.ok);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onScanCamera() {
    setError(false);
    setOk(false);
    setScanHint(null);
    setBusy(true);
    try {
      const scanned = await qrScanner.scan();
      if (!scanned) {
        setScanHint(t('events.scan.cameraUnavailable'));
        return;
      }
      setToken(scanned);
      await submit(scanned);
    } catch {
      setScanHint(t('events.scan.cameraUnavailable'));
    } finally {
      setBusy(false);
    }
  }

  function back() {
    if (router.canGoBack?.()) router.back();
    else router.replace('/(tabs)/home' as Href);
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('events.scan.title')}
        leading={{ kind: 'back', label: t('events.scan.back'), onPress: back }}
      />
      <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3] }}>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
          {t('events.scan.hint')}
        </Text>
        <Button
          label={t('events.scan.camera')}
          variant="secondary"
          onPress={() => void onScanCamera()}
          disabled={busy}
          accessibilityLabel={t('events.scan.camera')}
        />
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
        {scanHint ? <Banner tone="info" message={scanHint} /> : null}
        {error ? <Banner tone="danger" message={t('events.scan.error')} /> : null}
        {ok ? <Banner tone="info" message={t('events.scan.ok')} /> : null}
      </View>
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('events.scan.submit'),
            onPress: () => void submit(token),
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
