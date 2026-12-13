import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { checkInQr } from '../attendanceApi';
import { extractAttendanceToken } from '../attendanceQrUrl';

/**
 * `/a/{token}` — 아이폰 기본 카메라·카톡이 연 출석 URL 착지 (FR-A09, SCR-405).
 * 토큰을 꺼내 `check_in_qr` 호출. 구 토큰·URL 모두 extract로 호환.
 */
export function AttendanceQrHandoffScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { token: raw } = useLocalSearchParams<{ token: string }>();
  const param = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[0] : '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    async function run() {
      const token = extractAttendanceToken(param);
      if (!token) {
        if (!cancelled) setStatus('error');
        return;
      }
      try {
        await checkInQr(token);
        if (!cancelled) setStatus('ok');
      } catch {
        if (!cancelled) setStatus('error');
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [param]);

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
          {t('events.scan.handoffHint')}
        </Text>
        {status === 'loading' ? (
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>…</Text>
        ) : null}
        {status === 'ok' ? <Banner tone="info" message={t('events.scan.ok')} /> : null}
        {status === 'error' ? <Banner tone="danger" message={t('events.scan.error')} /> : null}
      </View>
      <BottomActionBar
        actions={[
          {
            label: t('events.scan.openScan'),
            onPress: () => router.replace('/scan' as Href),
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
