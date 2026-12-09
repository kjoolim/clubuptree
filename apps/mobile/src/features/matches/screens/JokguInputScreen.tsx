import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { validateJokguMatch } from '@clubuptree/core';

import { useClubStore } from '../../club/clubStore';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { submitJokguMatch } from '../api';

type SetRow = { s1: number; s2: number };

export function JokguInputScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { eventId, side1, side2 } = useLocalSearchParams<{
    eventId?: string;
    side1?: string;
    side2?: string;
  }>();
  const clubId = useClubStore((s) => s.activeClubId);
  const [sets, setSets] = useState<SetRow[]>([
    { s1: 0, s2: 0 },
    { s1: 0, s2: 0 },
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const team1 = (side1 ?? '').split(',').filter(Boolean);
  const team2 = (side2 ?? '').split(',').filter(Boolean);

  const rules = { pointsPerSet: 15, setsToWin: 2, deuceCap: 17 as number | null };
  const validation = useMemo(
    () =>
      validateJokguMatch(
        sets.map((s, i) => ({ setNo: i + 1, side1: s.s1, side2: s.s2 })),
        rules,
      ),
    [sets],
  );

  function bump(index: number, side: 's1' | 's2', delta: number) {
    setSets((prev) =>
      prev.map((row, i) =>
        i === index ? { ...row, [side]: Math.max(0, row[side] + delta) } : row,
      ),
    );
  }

  async function onSave() {
    if (!clubId || !validation.ok) return;
    setBusy(true);
    setError(null);
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
      await submitJokguMatch({
        club_id: clubId,
        event_id: eventId,
        side1: team1,
        side2: team2,
        sets,
        idempotency_key: key,
      });
      router.back();
    } catch {
      setError(t('match.jokgu.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('match.jokgu.title')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t('match.jokgu.ruleBanner', { points: 15, cap: 17 })}
      </Text>
      {error ? <Banner tone="danger" message={error} /> : null}
      {!validation.ok ? (
        <Banner tone="warning" message={t(`match.jokgu.reason.${validation.reason}`)} />
      ) : null}
      {sets.map((row, index) => (
        <View
          key={index}
          style={{
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            gap: theme.space[2],
          }}
        >
          <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
            {t('match.jokgu.set', { n: index + 1 })}
          </Text>
          {(['s1', 's2'] as const).map((side) => (
            <View key={side} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, minWidth: 48 }}>
                {side === 's1' ? t('match.jokgu.side1') : t('match.jokgu.side2')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="-"
                onPress={() => bump(index, side, -1)}
              >
                <Text style={{ fontFamily: fontFamily.bold, fontSize: 24, color: theme.colors.brandText }}>−</Text>
              </Pressable>
              <Text style={{ fontFamily: fontFamily.bold, fontSize: 28, color: theme.colors.ink, minWidth: 40, textAlign: 'center' }}>
                {row[side]}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="+"
                onPress={() => bump(index, side, 1)}
              >
                <Text style={{ fontFamily: fontFamily.bold, fontSize: 24, color: theme.colors.brandText }}>+</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ))}
      <BottomActionBar
        hint={validation.ok ? t('match.jokgu.adminConfirm') : t('match.jokgu.fixHint')}
        actions={[
          {
            label: busy ? '…' : t('match.jokgu.save'),
            onPress: () => {
              if (!validation.ok || busy) return;
              void onSave();
            },
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}
