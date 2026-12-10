import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, Text, View } from 'react-native';

import { getSupabase } from '../../../lib/supabase/client';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { canMakeTeams } from '../../teams/api';
import { getEventDetail, rsvpEvent, type RsvpStatus } from '../rsvpApi';

type Detail = Awaited<ReturnType<typeof getEventDetail>>;

export function EventDetailScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubRole = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.role);
  const isAdmin = clubRole === 'owner' || clubRole === 'admin';
  const sport = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId)?.sport);
  const [canPair, setCanPair] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setDetail(await getEventDetail(id));
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  useEffect(() => {
    if (!id) return;
    void canMakeTeams(id)
      .then(setCanPair)
      .catch(() => setCanPair(false));
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const channel = getSupabase()
      .channel(`rsvp-${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'event_rsvps', filter: `event_id=eq.${id}` },
        () => {
          void reload().catch(() => setError(true));
        },
      )
      .subscribe();
    return () => {
      void getSupabase().removeChannel(channel);
    };
  }, [id, reload]);

  async function respond(status: Exclude<RsvpStatus, 'waitlist'>) {
    if (!id || !detail) return;
    const prev = detail;
    setBusy(true);
    setError(false);
    setDetail({
      ...detail,
      my_rsvp: { status, waitlist_pos: null },
      going_count:
        status === 'going'
          ? detail.my_rsvp?.status === 'going'
            ? detail.going_count
            : detail.going_count + 1
          : detail.my_rsvp?.status === 'going'
            ? Math.max(0, detail.going_count - 1)
            : detail.going_count,
    });
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${status}`;
      const result = await rsvpEvent(id, status, key);
      setDetail((d) =>
        d
          ? {
              ...d,
              my_rsvp: { status: result.status, waitlist_pos: result.waitlist_pos ?? null },
            }
          : d,
      );
      await reload();
    } catch {
      setDetail(prev);
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <View style={{ flex: 1, padding: theme.space[4], backgroundColor: theme.colors.bg }}>
        {error ? <Banner tone="danger" message={t('events.detail.error')} /> : null}
      </View>
    );
  }

  const ev = detail.event;
  const mine = detail.my_rsvp?.status;
  // 종목별 주요 버튼 (감사 2026-12-10 §2.1): 골프=조편성, 족구=편짜기
  const pairingLabel =
    sport === 'golf'
      ? t(canPair ? 'events.detail.groupsMake' : 'events.detail.groupsMine')
      : t('events.detail.teams');

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={detail.going}
        keyExtractor={(item) => item.user_id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[3] }}>
            <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
              {ev.title}
            </Text>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {new Date(ev.starts_at).toLocaleString()}
              {ev.place_name ? ` · ${ev.place_name}` : ''}
            </Text>
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>
              {t('events.detail.goingCount', { count: detail.going_count, capacity: ev.capacity ?? '—' })}
            </Text>
            {mine === 'waitlist' ? (
              <Banner tone="info" message={t('events.detail.waitlist', { pos: detail.my_rsvp?.waitlist_pos ?? 1 })} />
            ) : null}
            {error ? <Banner tone="danger" message={t('events.detail.error')} /> : null}
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('events.detail.attendees')}</Text>
            {isAdmin ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('events.detail.edit')}
                onPress={() => router.push(`/event/${id}/edit` as Href)}
              >
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                  {t('events.detail.edit')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('events.detail.attendance')}
              onPress={() => router.push(`/event/${id}/attendance` as Href)}
            >
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                {t('events.detail.attendance')}
              </Text>
            </Pressable>
            {sport ? (
              <Button
                label={pairingLabel}
                size="lg"
                onPress={() =>
                  router.push(`/event/${id}/${sport === 'golf' ? 'groups' : 'teams'}` as Href)
                }
              />
            ) : null}
            {ev.kind === 'tournament' ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('events.detail.standings')}
                  onPress={() => router.push(`/tournament/${id}` as Href)}
                >
                  <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                    {t('events.detail.standings')}
                  </Text>
                </Pressable>
                {isAdmin ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('handicap.event.title')}
                      onPress={() => router.push(`/tournament/${id}/handicaps` as Href)}
                    >
                      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                        {t('handicap.event.title')}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('events.detail.bulkResults')}
                      onPress={() => router.push(`/event/${id}/bulk-results` as Href)}
                    >
                      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                        {t('events.detail.bulkResults')}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('awards.preview.title')}
                      onPress={() => router.push(`/tournament/${id}/awards` as Href)}
                    >
                      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>
                        {t('awards.preview.title')}
                      </Text>
                    </Pressable>
                  </>
                ) : null}
              </>
            ) : null}
          </View>
        }
        renderItem={({ item }) => <ListRow title={item.name} />}
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('events.detail.noAttendees')}</Text>
        }
      />
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('events.detail.going'),
            onPress: () => void respond('going'),
            variant: mine === 'going' ? 'primary' : 'secondary',
          },
          {
            label: t('events.detail.notGoing'),
            onPress: () => void respond('not_going'),
            variant: mine === 'not_going' ? 'primary' : 'secondary',
          },
          {
            label: t('events.detail.maybe'),
            onPress: () => void respond('maybe'),
            variant: mine === 'maybe' ? 'primary' : 'soft',
          },
        ]}
      />
    </View>
  );
}
