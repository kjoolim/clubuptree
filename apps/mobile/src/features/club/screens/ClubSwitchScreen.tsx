import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../../lib/auth/AuthContext';
import { deviceTimeZone } from '../../../lib/datetime';
import { nextEventWhen } from '../../home/nextEvent';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { listClubSwitchCards, type ClubSwitchCard } from '../clubSwitchApi';
import { useClubStore } from '../clubStore';
import { selectActiveClub } from '../selectActiveClub';

/** SCR-005a 클럽 선택/전환 — from=entry면 제목 '클럽 선택'·뒤로 없음 */
export function ClubSwitchScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ from?: string }>();
  const isEntry = params.from === 'entry';
  const activeClubId = useClubStore((s) => s.activeClubId);
  const setClubs = useClubStore((s) => s.setClubs);

  const [cards, setCards] = useState<ClubSwitchCard[] | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    setError(false);
    try {
      const rows = await listClubSwitchCards();
      setCards(rows);
      setClubs(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          sport: r.sport,
          role: r.role,
          level: r.level,
        })),
      );
    } catch {
      setError(true);
      setCards([]);
    }
  }, [setClubs]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const title = isEntry ? t('club.switch.selectTitle') : t('club.switch.title');
  const backLabel = isEntry ? undefined : t('me.back');
  const createFooter = (
    <View
      style={{
        padding: theme.space[4],
        paddingBottom: theme.space[4] + insets.bottom,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
        backgroundColor: theme.colors.surface,
      }}
    >
      <Button
        label={t('club.switch.create')}
        variant="secondary"
        onPress={() => router.push('/club/new' as Href)}
        accessibilityLabel={t('club.switch.create')}
      />
    </View>
  );

  if (cards === null) {
    return (
      <ScrollScreen title={title} backLabel={backLabel} fallbackHref={'/home' as Href}>
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
      </ScrollScreen>
    );
  }

  if (error) {
    return (
      <ScrollScreen title={title} backLabel={backLabel} fallbackHref={'/home' as Href}>
        <EmptyState
          message={t('club.switch.error')}
          actionLabel={t('club.switch.retry')}
          onAction={() => void reload()}
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      title={title}
      backLabel={backLabel}
      fallbackHref={'/home' as Href}
      contentContainerStyle={{ gap: theme.space[3] }}
      footer={createFooter}
    >
      {cards.length === 0 ? (
        <EmptyState
          message={t('club.switch.empty')}
          actionLabel={t('club.switch.create')}
          onAction={() => router.push('/club/new' as Href)}
        />
      ) : null}
      {cards.map((item) => {
        const sport = t(`club.create.sport${sportKey(item.sport)}`);
        const role = t(`me.clubs.role.${item.role}`);
        const meta = t('club.switch.meta', { sport, role });
        const whenLine = item.next_event
          ? nextEventWhen(
              item.next_event.starts_at,
              item.next_event.place_name,
              deviceTimeZone(),
              i18n.language,
            )
          : null;
        const nextLine = item.next_event
          ? t('club.switch.nextEvent', { title: item.next_event.title, when: whenLine })
          : t('club.switch.noNextEvent');
        const isLast = item.id === activeClubId;
        const badges: { key: string; label: string; variant: 'warning-soft' | 'brand-soft' }[] =
          [];
        if (item.unanswered_event_count > 0) {
          badges.push({
            key: 'rsvp',
            label: t('club.switch.badgeUnanswered', { count: item.unanswered_event_count }),
            variant: 'warning-soft',
          });
        }
        if (item.pending_join_count > 0) {
          badges.push({
            key: 'join',
            label: t('club.switch.badgeJoin', { count: item.pending_join_count }),
            variant: 'brand-soft',
          });
        }

        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={t('club.switch.pick', { name: item.name })}
            accessibilityState={{ selected: isLast }}
            onPress={() => {
              if (!user) return;
              void selectActiveClub(user.id, item.id).then(() => {
                router.replace('/home' as Href);
              });
            }}
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radius.md,
              padding: theme.space[4],
              borderWidth: 1,
              borderColor: theme.colors.line,
              gap: theme.space[2],
              ...(isLast ? theme.shadow.card : null),
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.space[2],
              }}
            >
              <Text
                style={{ ...theme.text.bodyStrong, color: theme.colors.ink, flex: 1 }}
                numberOfLines={1}
              >
                {item.name}
              </Text>
              {isLast ? <Badge label={t('club.switch.lastUsed')} variant="neutral" /> : null}
            </View>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{meta}</Text>
            <Text style={{ ...theme.text.caption, color: theme.colors.ink }}>{nextLine}</Text>
            {badges.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[1] }}>
                {badges.map((b) => (
                  <Badge key={b.key} label={b.label} variant={b.variant} />
                ))}
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollScreen>
  );
}

function sportKey(sport: ClubSwitchCard['sport']): 'Golf' | 'Jokgu' | 'Badminton' {
  if (sport === 'golf') return 'Golf';
  if (sport === 'badminton') return 'Badminton';
  return 'Jokgu';
}
