import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../../lib/auth/AuthContext';
import { deviceTimeZone } from '../../../lib/datetime';
import { nextEventWhen } from '../../home/nextEvent';
import { Badge } from '../../../ui/Badge';
import { EmptyState } from '../../../ui/EmptyState';
import { ScrollScreen } from '../../../ui/ScrollScreen';
import { useTheme } from '../../../ui/theme';
import { fontFamily, tabularNums } from '../../../ui/tokens';
import {
  defaultEmblemColor,
  listClubSwitchCards,
  type ClubSwitchCard,
} from '../clubSwitchApi';
import { useClubStore } from '../clubStore';
import { selectActiveClub } from '../selectActiveClub';

/** SCR-005a 클럽 선택/전환 — from=entry면 제목 '클럽 선택'·뒤로 없음 · 리프레시 T-212 */
export function ClubSwitchScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, profile } = useAuth();
  const params = useLocalSearchParams<{ from?: string }>();
  const isEntry = params.from === 'entry';
  const activeClubId = useClubStore((s) => s.activeClubId);
  const setClubs = useClubStore((s) => s.setClubs);

  const [cards, setCards] = useState<ClubSwitchCard[] | null>(null);
  const [error, setError] = useState(false);

  const greetingPeriod = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'morning' as const;
    if (hour < 18) return 'afternoon' as const;
    return 'evening' as const;
  }, []);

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

  const createButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('club.switch.create')}
      onPress={() => router.push('/club/new' as Href)}
      style={({ pressed }) => ({
        minHeight: theme.size.touchMin + theme.space[1],
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.colors.lineStrong,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: theme.space[2],
        opacity: pressed ? 0.85 : 1,
        backgroundColor: 'transparent',
      })}
    >
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>+</Text>
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{t('club.switch.create')}</Text>
    </Pressable>
  );

  const createFooter = (
    <View
      style={{
        padding: theme.space[4],
        paddingBottom: theme.space[4] + insets.bottom,
        backgroundColor: theme.colors.bg,
      }}
    >
      {createButton}
    </View>
  );

  function renderCards() {
    if (cards === null) return null;
    return (
      <>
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
          const emblemBg = item.theme_color ?? defaultEmblemColor(item.sport);
          const emblemLabel = item.name.trim().slice(0, 1) || '?';
          const badges: {
            key: string;
            label: string;
            variant: 'warning-soft' | 'accent-soft';
          }[] = [];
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
              variant: 'accent-soft',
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
                borderRadius: theme.radius.lg - 2,
                padding: theme.space[4] + 2,
                borderWidth: isLast ? 1.5 : 1,
                borderColor: isLast ? theme.colors.brand : theme.colors.line,
                gap: theme.space[3],
                ...(isLast ? theme.shadow.float : null),
              }}
            >
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[3] + 2,
                }}
              >
                <View
                  accessibilityRole="image"
                  accessibilityLabel={t('club.switch.emblem', { name: item.name })}
                  style={{
                    width: theme.size.avatarMd + theme.space[2],
                    height: theme.size.avatarMd + theme.space[2],
                    borderRadius: theme.radius.md,
                    backgroundColor: emblemBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      ...theme.text.heading,
                      fontFamily: fontFamily.bold,
                      color: theme.colors.bg,
                    }}
                  >
                    {emblemLabel}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text
                    style={{
                      ...theme.text.bodyStrong,
                      fontFamily: fontFamily.bold,
                      color: theme.colors.ink,
                    }}
                    numberOfLines={1}
                  >
                    {item.name}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{meta}</Text>
                </View>
                {isLast ? <Badge label={t('club.switch.lastUsed')} variant="brand-soft" /> : null}
              </View>
              <View
                style={{
                  marginTop: theme.space[1],
                  paddingTop: theme.space[3],
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.lineSoft,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space[2],
                }}
              >
                <Text
                  style={{
                    ...theme.text.caption,
                    color: item.next_event ? theme.colors.ink : theme.colors.inkMuted,
                    flex: 1,
                    ...tabularNums,
                  }}
                  numberOfLines={2}
                >
                  {nextLine}
                </Text>
                {badges.length > 0 ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: theme.space[1],
                      justifyContent: 'flex-end',
                    }}
                  >
                    {badges.map((b) => (
                      <Badge key={b.key} label={b.label} variant={b.variant} />
                    ))}
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </>
    );
  }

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

  // 시작 분기: 리프레시 인사·큰 제목 (ScreenHeader 없음, 접근성 제목은 숨은 header)
  if (isEntry) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
        <Text
          accessibilityRole="header"
          style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
        >
          {title}
        </Text>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[8],
            paddingBottom: theme.space[4],
            gap: theme.space[3],
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ paddingHorizontal: theme.space[2], marginBottom: theme.space[2] }}>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t(`club.switch.greeting.${greetingPeriod}`, {
                name: profile?.nickname ?? t('club.switch.greetingFallback'),
              })}
            </Text>
            <Text
              style={{
                ...theme.text.display,
                color: theme.colors.ink,
                marginTop: theme.space[1] + 2,
              }}
            >
              {t('club.switch.entryTitle')}
            </Text>
          </View>
          {renderCards()}
        </ScrollView>
        {createFooter}
      </View>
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
      {renderCards()}
    </ScrollScreen>
  );
}

function sportKey(sport: ClubSwitchCard['sport']): 'Golf' | 'Jokgu' | 'Badminton' {
  if (sport === 'golf') return 'Golf';
  if (sport === 'badminton') return 'Badminton';
  return 'Jokgu';
}
