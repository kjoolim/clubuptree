import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Chip } from '../../../ui/Chip';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SearchField } from '../../../ui/SearchField';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { deviceTimeZone } from '../../../lib/datetime';
import { useClubStore } from '../../club/clubStore';
import { listClubMembers } from '../../club/membersApi';
import { getEventForEdit, upsertEvent, type EditableEvent } from '../api';
import { buildEventInput, formFromEvent } from '../eventForm';
import { filterFacilitatorCandidates, toggleFacilitatorId } from '../facilitatorPick';

type Member = Awaited<ReturnType<typeof listClubMembers>>[number];

/**
 * 일정 진행자만 고르는 화면 (CLU-170 A2, FR-B27, SCR-102 [진행자 지정]).
 * /edit 전체 폼 대신 검색·칩·저장만 — upsert_event로 locked 시리즈도 반영.
 */
export function EventFacilitatorsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activeClub = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = activeClub?.id ?? null;
  const sport = activeClub?.sport ?? 'jokgu';

  const [timeZone] = useState(deviceTimeZone);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [original, setOriginal] = useState<EditableEvent | null>(null);

  useEffect(() => {
    if (!id || !clubId) return;
    let alive = true;
    Promise.all([getEventForEdit(id), listClubMembers(clubId)])
      .then(([ev, list]) => {
        if (!alive) return;
        setOriginal(ev);
        setSelectedIds(ev.facilitator_ids);
        setMembers(list);
      })
      .catch(() => alive && setLoadError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, clubId]);

  const visible = useMemo(
    () => filterFacilitatorCandidates(members, query, selectedIds),
    [members, query, selectedIds],
  );

  function goBack() {
    if (router.canGoBack()) router.back();
    else if (id) router.replace(`/event/${id}` as Href);
  }

  async function save() {
    if (!id || !clubId || !original) return;
    const form = { ...formFromEvent(original, timeZone), facilitatorIds: selectedIds };
    const built = buildEventInput(form, { clubId, sport, timeZone, now: new Date(), id });
    if (!built.ok) {
      setSaveError(true);
      return;
    }
    setBusy(true);
    setSaveError(false);
    try {
      await upsertEvent(built.input);
      goBack();
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('events.facilitators.title')}
        subtitle={original?.title}
        leading={{ kind: 'back', label: t('events.facilitators.back'), onPress: goBack }}
      />
      {loadError ? <Banner tone="danger" message={t('events.facilitators.loadError')} /> : null}
      {saveError ? <Banner tone="danger" message={t('events.facilitators.error')} /> : null}
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8],
          gap: theme.space[3],
        }}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <Skeleton height={120} />
        ) : (
          <>
            <SearchField
              value={query}
              onChangeText={setQuery}
              accessibilityLabel={t('events.facilitators.search')}
              clearLabel={t('events.facilitators.searchClear')}
              placeholder={t('events.facilitators.searchPlaceholder')}
            />
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('events.facilitators.hint')}
            </Text>
            {visible.length === 0 ? (
              <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
                {t('events.facilitators.empty')}
              </Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {visible.map((m) => (
                  <Chip
                    key={m.user_id}
                    label={m.name}
                    selected={selectedIds.includes(m.user_id)}
                    onPress={() => setSelectedIds((ids) => toggleFacilitatorId(ids, m.user_id))}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: busy ? t('events.facilitators.saving') : t('events.facilitators.save'),
            onPress: () => void save(),
            disabled: busy || loading || loadError || !clubId || !original,
          },
        ]}
      />
    </View>
  );
}
