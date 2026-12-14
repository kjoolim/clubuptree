import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { EmptyState } from '../../../ui/EmptyState';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { getCourseHolePars, getGolfRound, getMatch, type GolfRoundRow, type MatchRow } from '../api';
import { resolveDisplayHolePars } from '../scorecardView';

/**
 * CLU-179: 홀별 입력 진입점 (보기 CTA).
 * 실제 홀별 입력 UI는 CLU-180. 여기서는 파 미상 안내 + 다음 단계 안내만.
 */
export function HoleByHoleScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubs = useClubStore((s) => s.clubs);
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [round, setRound] = useState<GolfRoundRow | null>(null);
  const [holePars, setHolePars] = useState<number[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const club = clubs.find((c) => c.id === match?.club_id);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';

  const reload = useCallback(async () => {
    if (!id) return;
    setLoadError(false);
    const m = await getMatch(id);
    if (m.sport !== 'golf') {
      setMatch(m);
      setRound(null);
      setHolePars(null);
      return;
    }
    const r = await getGolfRound(id);
    setMatch(m);
    setRound(r);
    if (!r) {
      setHolePars(null);
      return;
    }
    const holes = (r.holes === 9 ? 9 : 18) as 9 | 18;
    try {
      const pars = await getCourseHolePars(r.front_course_id, r.back_course_id, m.club_id);
      setHolePars(resolveDisplayHolePars(holes, r.hole_pars, pars.front, pars.back));
    } catch {
      setHolePars(resolveDisplayHolePars(holes, r.hole_pars, null, null));
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setLoadError(true));
  }, [reload]);

  const backHref = `/match/${id}` as Href;

  return (
    <ScrollScreen
      title={t('match.holes.title')}
      backLabel={t('match.holes.back')}
      fallbackHref={backHref}
    >
      {loadError ? <Banner tone="danger" message={t('match.detail.error')} /> : null}
      {match && match.sport !== 'golf' ? (
        <EmptyState
          message={t('match.holes.notGolf')}
          actionLabel={t('match.holes.backToDetail')}
          onAction={() => router.replace(backHref)}
        />
      ) : null}
      {match?.sport === 'golf' && holePars == null ? (
        <Banner
          tone="warning"
          message={
            isAdmin
              ? t('match.detail.holeParsMissingAdmin')
              : t('match.detail.holeParsMissingMember')
          }
        />
      ) : null}
      {match?.sport === 'golf' && !loadError ? (
        <View style={{ gap: theme.space[3], paddingTop: theme.space[2] }}>
          {round ? (
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {round.course_name}
            </Text>
          ) : null}
          <EmptyState
            message={
              holePars == null
                ? t('match.holes.waitForPars')
                : t('match.holes.comingSoon')
            }
            actionLabel={t('match.holes.backToDetail')}
            onAction={() => router.replace(backHref)}
          />
        </View>
      ) : null}
    </ScrollScreen>
  );
}
