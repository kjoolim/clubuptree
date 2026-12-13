import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { getBrowserContext, openInExternalBrowser } from '../../../lib/platform/browserEnv';
import { LiveQrViewfinder } from '../../../lib/platform/LiveQrViewfinder';
import type { LiveQrCameraError } from '../../../lib/platform/LiveQrViewfinder.types';
import { qrScanner } from '../../../lib/platform/qrScanner';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { checkInQr } from '../attendanceApi';
import { extractAttendanceToken } from '../attendanceQrUrl';

/** SCR-405 QR 출석 스캔 — 실시간 뷰파인더 + 붙여넣기 (FR-A09, FLOW-03) */
export function ScanAttendanceScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [token, setToken] = useState('');
  const [error, setError] = useState(false);
  const [scanHint, setScanHint] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewfinderActive, setViewfinderActive] = useState(true);
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    setInApp(getBrowserContext().kakaoInApp);
  }, []);

  const submit = useCallback(async (value: string) => {
    const trimmed = extractAttendanceToken(value);
    if (!trimmed) {
      setError(true);
      return;
    }
    setBusy(true);
    setError(false);
    setOk(false);
    setScanHint(null);
    setViewfinderActive(false);
    try {
      const result = await checkInQr(trimmed);
      setOk(result.ok);
      setToken(trimmed);
    } catch {
      setError(true);
      setViewfinderActive(true);
    } finally {
      setBusy(false);
    }
  }, []);

  const onCode = useCallback(
    (raw: string) => {
      if (busy || ok) return;
      void submit(raw);
    },
    [busy, ok, submit],
  );

  const onCameraError = useCallback(
    (kind: LiveQrCameraError) => {
      const key =
        kind === 'permission'
          ? 'events.scan.permissionDenied'
          : kind === 'no-camera'
            ? 'events.scan.noCamera'
            : kind === 'in-app'
              ? 'events.scan.inAppBrowser'
              : 'events.scan.cameraUnavailable';
      setScanHint(t(key));
      if (kind === 'in-app') setInApp(true);
    },
    [t],
  );

  async function onScanPhoto() {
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
      await submit(scanned);
    } catch {
      setScanHint(t('events.scan.cameraUnavailable'));
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setViewfinderActive(false);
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
        <LiveQrViewfinder
          active={viewfinderActive && !ok}
          onCode={onCode}
          onError={onCameraError}
          accessibilityLabel={t('events.scan.viewfinder')}
        />
        {inApp ? (
          <Button
            label={t('events.scan.openExternal')}
            variant="secondary"
            onPress={openInExternalBrowser}
            accessibilityLabel={t('events.scan.openExternal')}
          />
        ) : null}
        <Button
          label={t('events.scan.camera')}
          variant="secondary"
          onPress={() => void onScanPhoto()}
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
