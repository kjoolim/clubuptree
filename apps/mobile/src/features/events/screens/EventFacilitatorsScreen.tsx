import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SearchField } from '../../../ui/SearchField';
import { Skeleton } from '../../../ui/Skeleton';
import { useTheme } from '../../../ui/theme';
import { deviceTimeZone } from '../../../lib/datetime';
import { useClubStore } from '../../club/clubStore';
import { listClubMembers } from '../../club/membersApi';
import { listRosterMembers } from '../../roster/api';
import { getEventForEdit, upsertEvent, type EditableEvent } from '../api';
import {
  FacilitatorMemberPicker,
  facilitatorIdsForSave,
  type FacilitatorPickMember,
} from '../components/FacilitatorMemberPicker';
import { buildEventInput, formFromEvent } from '../eventForm';
import { placeholderUserIds } from '../facilitatorPick';

/**
 * 일정 진행자만 고르는 화면 (CLU-170 A2·A3, FR-B27, SCR-102 [진행자 지정]).
 * 명부(placeholder)는 회색·선택 불가 + 초대 링크.
 */
export function EventFacilitatorsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activeClub = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = activeClub?.id ?? null;
  const clubName = activeClub?.name ?? '';
  const sport = activeClub?.sport ?? 'jokgu';

  const [timeZone] = useState(deviceTimeZone);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<FacilitatorPickMember[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [original, setOriginal] = useState<EditableEvent | null>(null);

  useEffect(() => {
    if (!id || !clubId) return;
    let alive = true;
    // list_roster_members = 활성 명부(자리) = profiles.is_placeholder (user_id 유무 아님)
    Promise.all([
      getEventForEdit(id),
      listClubMembers(clubId),
      listRosterMembers(clubId).catch(() => [] as Awaited<ReturnType<typeof listRosterMembers>>),
    ])
      .then(([ev, list, roster]) => {
        if (!alive) return;
        const placeholders = placeholderUserIds(roster);
        const picks: FacilitatorPickMember[] = list.map((m) => ({
          user_id: m.user_id,
          name: m.name,
          is_placeholder: Boolean(m.is_placeholder) || placeholders.has(m.user_id),
        }));
        setOriginal(ev);
        setMembers(picks);
        setSelectedIds(facilitatorIdsForSave(ev.facilitator_ids, picks));
      })
      .catch(() => alive && setLoadError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id, clubId]);

  function goBack() {
    if (router.canGoBack()) router.back();
    else if (id) router.replace(`/event/${id}` as Href);
  }

  async function save() {
    if (!id || !clubId || !original) return;
    const ids = facilitatorIdsForSave(selectedIds, members);
    const form = { ...formFromEvent(original, timeZone), facilitatorIds: ids };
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
        ) : clubId ? (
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
            <FacilitatorMemberPicker
              clubId={clubId}
              clubName={clubName}
              members={members}
              selectedIds={selectedIds}
              onChange={setSelectedIds}
              query={query}
            />
          </>
        ) : null}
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
