import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { upsertEvent } from '../api';

function toLocalInputValue(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseLocalInput(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function EventEditorScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { activeClubId } = useClubStore();
  const defaultStart = new Date();
  defaultStart.setMinutes(0, 0, 0);
  defaultStart.setHours(defaultStart.getHours() + 1);

  const [title, setTitle] = useState('');
  const [startsLocal, setStartsLocal] = useState(toLocalInputValue(defaultStart));
  const [placeName, setPlaceName] = useState('');
  const [capacity, setCapacity] = useState('16');
  const [weekly, setWeekly] = useState<'off' | 'on'>('off');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!activeClubId) return;
    const starts = parseLocalInput(startsLocal);
    if (!starts || title.trim().length < 1) {
      setError(true);
      return;
    }
    const ends = new Date(starts.getTime() + 2 * 60 * 60 * 1000);
    const byday = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][starts.getDay()];
    setBusy(true);
    setError(false);
    try {
      const id = await upsertEvent({
        club_id: activeClubId,
        title: title.trim(),
        starts_at: starts.toISOString(),
        ends_at: ends.toISOString(),
        place_name: placeName.trim() || null,
        capacity: capacity ? Number(capacity) : null,
        recurrence: weekly === 'on' ? `FREQ=WEEKLY;BYDAY=${byday}` : null,
        kind: 'regular',
      });
      router.replace(`/event/${id}` as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontFamily: fontFamily.regular,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
  } as const;

  return (
    <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], backgroundColor: theme.colors.bg }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('events.editor.title')}
      </Text>
      {error ? <Banner tone="danger" message={t('events.editor.error')} /> : null}

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.editor.name')}</Text>
      <TextInput value={title} onChangeText={setTitle} accessibilityLabel={t('events.editor.name')} style={inputStyle} />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.editor.starts')}</Text>
      <TextInput
        value={startsLocal}
        onChangeText={setStartsLocal}
        accessibilityLabel={t('events.editor.starts')}
        autoCapitalize="none"
        style={inputStyle}
      />
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('events.editor.startsHint')}</Text>

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.editor.place')}</Text>
      <TextInput value={placeName} onChangeText={setPlaceName} accessibilityLabel={t('events.editor.place')} style={inputStyle} />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.editor.capacity')}</Text>
      <TextInput
        value={capacity}
        onChangeText={setCapacity}
        keyboardType="number-pad"
        accessibilityLabel={t('events.editor.capacity')}
        style={inputStyle}
      />

      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.editor.weekly')}</Text>
      <SegmentedControl
        options={[
          { value: 'off', label: t('events.editor.weeklyOff') },
          { value: 'on', label: t('events.editor.weeklyOn') },
        ]}
        value={weekly}
        onChange={(v) => setWeekly(v as 'off' | 'on')}
        accessibilityLabel={t('events.editor.weekly')}
      />

      <Button
        label={t('events.editor.save')}
        onPress={() => void save()}
        loading={busy}
        disabled={!activeClubId}
        accessibilityLabel={t('events.editor.save')}
      />
    </ScrollView>
  );
}
