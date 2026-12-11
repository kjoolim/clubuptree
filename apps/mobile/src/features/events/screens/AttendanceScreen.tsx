import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { Toggle } from '../../../ui/Toggle';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { confirmAttendance, issueAttendanceQr } from '../attendanceApi';
import { AttendanceQrCode } from '../components/AttendanceQrCode';
import { getEventDetail } from '../rsvpApi';

type Mode = 'roster' | 'qr';

/** SCR-404 출석 체크 — 명단 / QR 이미지 (T-022·T-022a, FR-A09, FLOW-03) */
export function AttendanceScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [mode, setMode] = useState<Mode>('roster');
  const [title, setTitle] = useState('');
  const [going, setGoing] = useState<{ user_id: string; name: string }[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [qrToken, setQrToken] = useState<string | null>(null);
  const [qrExpires, setQrExpires] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    const detail = await getEventDetail(id);
    setTitle(detail.event.title);
    setGoing(detail.going);
    setChecked(Object.fromEntries(detail.going.map((g) => [g.user_id, true])));
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  useEffect(() => {
    if (mode !== 'qr' || !id) return;
    let cancelled = false;
    async function refresh() {
      try {
        const qr = await issueAttendanceQr(id!);
        if (cancelled) return;
        setQrToken(qr.token);
        setQrExpires(qr.expires_at);
        setError(false);
      } catch {
        if (!cancelled) setError(true);
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mode, id]);

  const selectedIds = useMemo(
    () => Object.entries(checked).filter(([, v]) => v).map(([k]) => k),
    [checked],
  );

  async function onConfirm() {
    if (!id) return;
    setBusy(true);
    setError(false);
    setDone(null);
    try {
      const result = await confirmAttendance(id, selectedIds);
      setDone(t('events.attendance.confirmed', { attended: result.attended, noShows: result.no_shows }));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
        <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
          {t('events.attendance.title')}
        </Text>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{title}</Text>
        <SegmentedControl
          value={mode}
          onChange={(v) => setMode(v as Mode)}
          options={[
            { value: 'roster', label: t('events.attendance.roster') },
            { value: 'qr', label: t('events.attendance.qr') },
          ]}
        />
        {error ? <Banner tone="danger" message={t('events.attendance.error')} /> : null}
        {done ? <Banner tone="info" message={done} /> : null}
      </View>

      {mode === 'roster' ? (
        <FlatList
          contentContainerStyle={{ paddingHorizontal: theme.space[4], paddingBottom: 120, gap: theme.space[2] }}
          data={going}
          keyExtractor={(item) => item.user_id}
          ListEmptyComponent={
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {t('events.attendance.empty')}
            </Text>
          }
          renderItem={({ item }) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.space[3],
              }}
            >
              <View style={{ flex: 1 }}>
                <ListRow title={item.name} />
              </View>
              <Toggle
                value={!!checked[item.user_id]}
                accessibilityLabel={t('events.attendance.toggle', { name: item.name })}
                onValueChange={(v) => setChecked((c) => ({ ...c, [item.user_id]: v }))}
              />
            </View>
          )}
        />
      ) : (
        <View style={{ padding: theme.space[4], gap: theme.space[3], alignItems: 'center' }}>
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink, alignSelf: 'stretch' }}>
            {t('events.attendance.qrHint')}
          </Text>
          {qrToken ? (
            <AttendanceQrCode value={qrToken} accessibilityLabel={t('events.attendance.qrCode')} />
          ) : (
            <View
              accessibilityLabel={t('events.attendance.qrLoading')}
              style={{
                minHeight: theme.space[8] * 8,
                alignSelf: 'stretch',
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
                padding: theme.space[4],
              }}
            >
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>…</Text>
            </View>
          )}
          {qrExpires ? (
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted, alignSelf: 'stretch' }}>
              {t('events.attendance.expires', { at: new Date(qrExpires).toLocaleTimeString() })}
            </Text>
          ) : null}
        </View>
      )}

      {mode === 'roster' ? (
        <BottomActionBar
          hint={busy ? '…' : undefined}
          actions={[
            {
              label: t('events.attendance.confirm'),
              onPress: () => void onConfirm(),
              variant: 'primary',
            },
          ]}
        />
      ) : null}
    </View>
  );
}
