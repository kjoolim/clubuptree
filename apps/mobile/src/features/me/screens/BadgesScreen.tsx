/**
 * SCR-503 배지·칭호 도감 (FR-C02·C03).
 * 전용 목업 PNG 없음 → Me 패턴·토큰으로 구성 (PR에 목업 차이 명시).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import {
  equipTitle,
  getEquippedTitleId,
  listTitles,
  loadBadgeCatalog,
  setFeaturedBadges,
  type BadgeCatalogItem,
  type TitleRow,
} from '../badgesApi';

const MAX_FEATURED = 3;

function isTitleUnlocked(
  title: TitleRow,
  level: number,
  ownedCodes: readonly string[],
): boolean {
  const unlock = title.unlock;
  if (typeof unlock.level === 'number') return level >= unlock.level;
  if (typeof unlock.badge === 'string') return ownedCodes.includes(unlock.badge);
  return false;
}

export function BadgesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const { activeClubId, clubs } = useClubStore();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const clubId = activeClubId;
  const userId = user?.id;
  const level = clubs.find((c) => c.id === clubId)?.level ?? 1;

  const catalogQuery = useQuery({
    queryKey: ['club', clubId, 'badges', userId],
    queryFn: () => loadBadgeCatalog(clubId!, userId!),
    enabled: Boolean(clubId && userId),
  });

  const titlesQuery = useQuery({
    queryKey: ['titles'],
    queryFn: listTitles,
  });

  const equippedQuery = useQuery({
    queryKey: ['club', clubId, 'equipped_title', userId],
    queryFn: () => getEquippedTitleId(clubId!, userId!),
    enabled: Boolean(clubId && userId),
  });

  const ownedCodes = useMemo(
    () => (catalogQuery.data?.items ?? []).filter((i) => i.earned).map((i) => i.code),
    [catalogQuery.data],
  );

  const featuredMutation = useMutation({
    mutationFn: (ids: string[]) => setFeaturedBadges(clubId!, ids),
    onSuccess: async () => {
      setNotice(t('me.badges.featuredSaved'));
      setError(false);
      await queryClient.invalidateQueries({ queryKey: ['club', clubId, 'badges'] });
    },
    onError: () => setError(true),
  });

  const equipMutation = useMutation({
    mutationFn: (titleId: string | null) => equipTitle(clubId!, titleId),
    onSuccess: async () => {
      setNotice(t('me.badges.titleSaved'));
      setError(false);
      await queryClient.invalidateQueries({ queryKey: ['club', clubId, 'equipped_title'] });
    },
    onError: () => setError(true),
  });

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/me' as Href);
  }

  function toggleFeatured(item: BadgeCatalogItem) {
    if (!item.earned || !catalogQuery.data) return;
    const current = new Set(catalogQuery.data.featuredIds);
    if (current.has(item.id)) current.delete(item.id);
    else {
      if (current.size >= MAX_FEATURED) {
        setNotice(t('me.badges.featuredMax'));
        return;
      }
      current.add(item.id);
    }
    featuredMutation.mutate([...current]);
  }

  if (!clubId) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
        <ScreenHeader
          title={t('me.badges.title')}
          leading={{ kind: 'back', label: t('me.back'), onPress: goBack }}
        />
        <View style={{ padding: theme.space[4] }}>
          <Banner tone="warning" message={t('me.badges.needClub')} />
        </View>
      </View>
    );
  }

  const items = catalogQuery.data?.items ?? [];
  const titles = titlesQuery.data ?? [];
  const equippedId = equippedQuery.data ?? null;
  const loading = catalogQuery.isLoading || titlesQuery.isLoading;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={t('me.badges.title')}
        leading={{ kind: 'back', label: t('me.back'), onPress: goBack }}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + insets.bottom,
          gap: theme.space[4],
        }}
      >
        {notice ? <Banner tone="info" message={notice} /> : null}
        {error ? <Banner tone="danger" message={t('me.badges.saveError')} /> : null}

        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
          {t('me.badges.featuredHint')}
        </Text>

        {loading ? (
          <View style={{ gap: theme.space[3] }}>
            <Skeleton height={theme.space[8]} />
            <Skeleton height={theme.space[8]} />
          </View>
        ) : catalogQuery.isError ? (
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('me.badges.loadError')}
            </Text>
            <Button
              label={t('me.badges.retry')}
              variant="secondary"
              onPress={() => void catalogQuery.refetch()}
            />
          </View>
        ) : (
          <View style={{ gap: theme.space[2] }}>
            {items.map((item) => {
              const name = t(item.name_key);
              const desc = t(item.desc_key);
              const state = !item.earned
                ? t('me.badges.locked')
                : item.featured
                  ? t('me.badges.featured')
                  : t('me.badges.earned');
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !item.earned, selected: item.featured }}
                  accessibilityLabel={`${name}, ${state}. ${desc}`}
                  disabled={!item.earned || featuredMutation.isPending}
                  onPress={() => toggleFeatured(item)}
                  style={{
                    minHeight: theme.size.touchMin,
                    padding: theme.space[4],
                    borderRadius: theme.radius.md,
                    borderWidth: 1,
                    borderColor: item.featured ? theme.colors.brand : theme.colors.line,
                    backgroundColor: item.earned ? theme.colors.surface : theme.colors.bg,
                    opacity: item.earned ? 1 : 0.55,
                    gap: theme.space[1],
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
                      style={{
                        ...theme.text.bodyStrong,
                        color: theme.colors.ink,
                        flex: 1,
                      }}
                    >
                      {name}
                    </Text>
                    <Text style={{ ...theme.text.caption, color: theme.colors.brandText }}>
                      {state}
                    </Text>
                  </View>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{desc}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ gap: theme.space[2], marginTop: theme.space[2] }}>
          <Text
            accessibilityRole="header"
            style={{
              ...theme.text.caption,
              fontFamily: theme.text.label.fontFamily,
              color: theme.colors.inkMuted,
            }}
          >
            {t('me.badges.titlesSection')}
          </Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('me.badges.titlesHint')}
          </Text>
          {titles.map((title) => {
            const unlocked = isTitleUnlocked(title, level, ownedCodes);
            const equipped = equippedId === title.id;
            const name = t(title.name_key);
            return (
              <Pressable
                key={title.id}
                accessibilityRole="button"
                accessibilityState={{ disabled: !unlocked, selected: equipped }}
                accessibilityLabel={`${name}, ${
                  equipped
                    ? t('me.badges.titleEquipped')
                    : unlocked
                      ? t('me.badges.titleReady')
                      : t('me.badges.titleLocked')
                }`}
                disabled={!unlocked || equipMutation.isPending}
                onPress={() => equipMutation.mutate(equipped ? null : title.id)}
                style={{
                  minHeight: theme.size.touchMin,
                  padding: theme.space[4],
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: equipped ? theme.colors.accent : theme.colors.line,
                  backgroundColor: theme.colors.surface,
                  opacity: unlocked ? 1 : 0.55,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space[2],
                }}
              >
                <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>{name}</Text>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {equipped
                    ? t('me.badges.titleEquipped')
                    : unlocked
                      ? t('me.badges.titleReady')
                      : t('me.badges.titleLocked')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
