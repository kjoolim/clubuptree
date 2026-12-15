import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import {
  listEventItems,
  setEventItemRsvp,
  upsertEventItem,
  type EventItem,
} from '../api';

/** CLU-186 PR1: 일정 구성 항목 목록·참석 토글·점심/저녁 추가 (최소 UI) */
export function EventItemsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const clubs = useClubStore((s) => s.clubs);
  const activeClubId = useClubStore((s) => s.activeClubId);
  const club = clubs.find((c) => c.id === activeClubId);
  const isAdmin = club?.role === 'owner' || club?.role === 'admin';

  const [items, setItems] = useState<EventItem[] | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(false);
    try {
      setItems(await listEventItems(id));
    } catch {
      setError(true);
      setItems([]);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function toggle(item: EventItem) {
    const next = !(item.my_attending ?? false);
    setBusy(true);
    setNotice(null);
    try {
      await setEventItemRsvp(item.id, next, next ? item.guest_count : 0);
      setNotice(t('settlement.items.saved'));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function addMeal(kind: 'lunch' | 'dinner') {
    if (!id) return;
    setBusy(true);
    setNotice(null);
    try {
      await upsertEventItem({
        event_id: id,
        kind,
        title: t(`settlement.kind.${kind}`),
        sort_order: kind === 'lunch' ? 1 : 2,
      });
      setNotice(t('settlement.items.saved'));
      await load();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const hasLunch = (items ?? []).some((i) => i.kind === 'lunch');
  const hasDinner = (items ?? []).some((i) => i.kind === 'dinner');

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('settlement.items.title')}
        leading={{
          kind: 'back',
          label: t('settlement.items.back'),
          onPress: () => router.back(),
        }}
      />
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}>
        {error ? <Banner tone="danger" message={t('settlement.items.loadError')} /> : null}
        {notice ? <Banner tone="info" message={notice} /> : null}
        {items == null ? (
          <Skeleton height={120} />
        ) : items.length === 0 ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('settlement.items.empty')}
          </Text>
        ) : (
          items.map((item) => {
            const attending = item.my_attending === true;
            return (
              <View
                key={item.id}
                style={{
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: theme.colors.lineSoft,
                  padding: theme.space[4],
                  gap: theme.space[3],
                }}
              >
                <View>
                  <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                    {item.title}
                  </Text>
                  <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                    {item.guest_count > 0
                      ? t('settlement.items.guests', { count: item.guest_count })
                      : String(item.attending_count)}
                  </Text>
                </View>
                <Button
                  label={
                    attending
                      ? t('settlement.items.attending')
                      : t('settlement.items.notAttending')
                  }
                  variant="secondary"
                  selected={attending}
                  disabled={busy}
                  onPress={() => void toggle(item)}
                />
              </View>
            );
          })
        )}

        {isAdmin && !hasLunch ? (
          <Button
            label={t('settlement.items.addLunch')}
            size="lg"
            disabled={busy}
            onPress={() => void addMeal('lunch')}
          />
        ) : null}
        {isAdmin && hasLunch && !hasDinner ? (
          <Button
            label={t('settlement.items.addDinner')}
            size="lg"
            disabled={busy}
            onPress={() => void addMeal('dinner')}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}
