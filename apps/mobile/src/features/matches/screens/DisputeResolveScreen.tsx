import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { getOpenDispute, listJokguSets, resolveDispute, type JokguSet, type MatchDispute } from '../api';

export function DisputeResolveScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [dispute, setDispute] = useState<MatchDispute | null>(null);
  const [sets, setSets] = useState<JokguSet[]>([]);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    const [d, s] = await Promise.all([getOpenDispute(id), listJokguSets(id)]);
    setDispute(d);
    setSets(s);
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function resolve(resolution: 'upheld' | 'corrected' | 'voided') {
    if (!dispute) return;
    setBusy(true);
    setError(false);
    try {
      const payload =
        resolution === 'corrected'
          ? {
              sets: sets.map((s) => ({ s1: s.side2, s2: s.side1 })),
            }
          : undefined;
      const result = await resolveDispute(dispute.id, resolution, payload);
      setDone(result.status);
      await reload();
      if (result.status === 'confirmed' || result.status === 'void') {
        router.back();
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('match.dispute.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace((id ? `/match/${id}` : '/record') as Href),
        }}
      />
      <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3] }}>
        {error ? <Banner tone="danger" message={t('match.dispute.error')} /> : null}
        {done ? <Banner tone="info" message={t('match.dispute.done', { status: done })} /> : null}
        {dispute ? (
          <>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink }}>
              {t('match.dispute.reason', { reason: dispute.reason })}
            </Text>
            <View style={{ gap: theme.space[1] }}>
              {sets.map((s) => (
                <Text key={s.set_no} style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                  {t('match.detail.setRow', { n: s.set_no, s1: s.side1, s2: s.side2 })}
                </Text>
              ))}
            </View>
          </>
        ) : (
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('match.dispute.none')}
          </Text>
        )}
      </View>
      {dispute && !busy ? (
        <BottomActionBar
          hint={t('match.dispute.hint')}
          actions={[
            { label: t('match.dispute.upheld'), onPress: () => void resolve('upheld'), variant: 'primary' },
            { label: t('match.dispute.corrected'), onPress: () => void resolve('corrected'), variant: 'secondary' },
            { label: t('match.dispute.voided'), onPress: () => void resolve('voided'), variant: 'danger-text' },
          ]}
        />
      ) : null}
    </View>
  );
}
