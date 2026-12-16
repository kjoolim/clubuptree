import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { DateField } from '../../../ui/DateField';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { Skeleton } from '../../../ui/Skeleton';
import { TimeField } from '../../../ui/TimeField';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { deviceTimeZone } from '../../../lib/datetime';
import { useClubStore } from '../../club/clubStore';
import { listClubMembers } from '../../club/membersApi';
import { GolfVenueSheet } from '../../golfVenues/components/GolfVenueSheet';
import { kakaoMapUrl, pickLabel } from '../../golfVenues/venueView';
import { listPlaces, type Place } from '../../places/api';
import { PlaceChips } from '../../places/components/PlaceChips';
import { activePlaces, defaultPlace } from '../../places/placeView';
import { listRosterMembers } from '../../roster/api';
import {
  createSeries,
  getEventForEdit,
  listScopeEvents,
  updateSeries,
  upsertEvent,
  type EditableEvent,
  type EventKind,
  type ScopeEvent,
  type SeriesPatch,
} from '../api';
import {
  FacilitatorMemberPicker,
  facilitatorIdsForSave,
  type FacilitatorPickMember,
} from '../components/FacilitatorMemberPicker';
import { RepeatSection } from '../components/RepeatSection';
import { ScopeSheet, type SheetScope } from '../components/ScopeSheet';
import { placeholderUserIds } from '../facilitatorPick';
import {
  buildEventInput,
  emptyForm,
  formFromEvent,
  nextActionAfterSave,
  withGolfVenue,
  withKind,
  withPlace,
  withStartTime,
  type DeadlinePreset,
  type EventForm,
  type EventFormError,
} from '../eventForm';
import { buildSeriesInput, repeatPreview, validateRepeat, type RepeatError } from '../repeatForm';
import {
  allowedScopes,
  changeItems,
  isEmptyPatch,
  isFacilitatorsOnlyPatch,
  scopeCounts,
  seriesPatchFrom,
  type ChangeItem,
  type EditSnapshot,
} from '../scopeForm';
import {
  applyEventSettlementPreset,
  getClubSettlementSettings,
  upsertEventItem,
  type ClubSettlementSettingsRow,
} from '../../settlement/api';

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <Text style={{ ...theme.text.label, color: theme.colors.ink }}>{label}</Text>
      {children}
      {error ? (
        <Text accessibilityRole="alert" style={{ ...theme.text.caption, color: theme.colors.danger }}>
          {error}
        </Text>
      ) : hint ? (
        <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>{hint}</Text>
      ) : null}
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text accessibilityRole="header" style={{ ...theme.text.heading, color: theme.colors.ink }}>
      {children}
    </Text>
  );
}

type Saved = { id: string; kind: EventKind; count: number };
type ScopeAsk = { patch: SeriesPatch; items: ChangeItem[] };

/** SCR-403 일정 만들기/수정 (FR-A04, FR-B27, 감사 2.2 · T-020a) */
export function EventEditorScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { id: editId } = useLocalSearchParams<{ id?: string }>();
  const activeClub = useClubStore((s) => s.clubs.find((c) => c.id === s.activeClubId));
  const clubId = activeClub?.id ?? null;
  const clubName = activeClub?.name ?? '';
  const sport = activeClub?.sport ?? 'jokgu';

  const [timeZone] = useState(deviceTimeZone);
  const [form, setForm] = useState<EventForm>(() => emptyForm(new Date(), timeZone));
  const [loading, setLoading] = useState(Boolean(editId));
  const [loadError, setLoadError] = useState(false);
  const [fieldError, setFieldError] = useState<EventFormError | RepeatError | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [members, setMembers] = useState<FacilitatorPickMember[]>([]);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  const [venueSheet, setVenueSheet] = useState(false);
  const [placesReady, setPlacesReady] = useState(false);
  // 반복 일정 수정 (FR-A32, SCR-403a): 고치기 전 값과 범위 시트 숫자
  const [original, setOriginal] = useState<EditableEvent | null>(null);
  const [scopeEvents, setScopeEvents] = useState<ScopeEvent[]>([]);
  const [scopeAsk, setScopeAsk] = useState<ScopeAsk | null>(null);
  /** CLU-186: 월례회 생성 시 점심·저녁 빠른 추가 */
  const [addLunch, setAddLunch] = useState(false);
  const [addDinner, setAddDinner] = useState(false);
  const [clubSettlement, setClubSettlement] = useState<ClubSettlementSettingsRow | null>(null);
  const isAdmin = activeClub?.role === 'owner' || activeClub?.role === 'admin';

  useEffect(() => {
    if (!editId) return;
    let alive = true;
    getEventForEdit(editId)
      .then((ev) => {
        if (!alive) return;
        setOriginal(ev);
        setForm(formFromEvent(ev, timeZone));
        if (ev.series_id) {
          listScopeEvents(ev.series_id, new Date())
            .then((list) => alive && setScopeEvents(list))
            .catch(() => undefined);
        }
      })
      .catch(() => alive && setLoadError(true))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [editId, timeZone]);

  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    getClubSettlementSettings(clubId)
      .then((s) => {
        if (alive) setClubSettlement(s);
      })
      .catch(() => undefined);
    // 명부 자리 계정 = list_roster_members (is_placeholder). user_id 유무로 판정하지 않는다 (CLU-170 A3)
    Promise.all([
      listClubMembers(clubId),
      listRosterMembers(clubId).catch(() => [] as Awaited<ReturnType<typeof listRosterMembers>>),
    ])
      .then(([list, roster]) => {
        if (!alive) return;
        const placeholders = placeholderUserIds(roster);
        setMembers(
          list.map((m) => ({
            user_id: m.user_id,
            name: m.name,
            is_placeholder: Boolean(m.is_placeholder) || placeholders.has(m.user_id),
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [clubId]);

  useEffect(() => {
    if (!clubId) return;
    let alive = true;
    listPlaces(clubId)
      .then((list) => alive && setPlaces(list))
      .catch(() => undefined)
      .finally(() => alive && setPlacesReady(true));
    return () => {
      alive = false;
    };
  }, [clubId]);

  // 새 일정은 클럽 기본 장소를 미리 고른다 (FR-A30)
  useEffect(() => {
    if (editId || !placesReady) return;
    const def = defaultPlace(places);
    if (def) setForm((f) => (f.placeId || f.placeName ? f : withPlace(f, def)));
  }, [editId, placesReady, places]);

  const placeChoices = places.filter((p) => !p.archived_at || p.id === form.placeId);
  const hasSavedPlaces = activePlaces(places).length > 0;

  function set<K extends keyof EventForm>(key: K, value: EventForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function ensureMealItems(eventId: string) {
    if (form.kind !== 'tournament') return;
    if (addLunch) {
      await upsertEventItem({
        event_id: eventId,
        kind: 'lunch',
        title: t('settlement.kind.lunch'),
        sort_order: 1,
      });
    }
    if (addDinner) {
      await upsertEventItem({
        event_id: eventId,
        kind: 'dinner',
        title: t('settlement.kind.dinner'),
        sort_order: 2,
      });
    }
  }

  async function save() {
    if (!clubId) return;
    const formToSave = {
      ...form,
      facilitatorIds: facilitatorIdsForSave(form.facilitatorIds, members),
    };
    const built = buildEventInput(formToSave, { clubId, sport, timeZone, now: new Date(), id: editId });
    if (!built.ok) {
      setFieldError(built.error);
      return;
    }
    const repeating = !editId && form.repeat.freq !== 'none';
    const repeatError = repeating ? validateRepeat(form.repeat, form.startDate, form.startTime) : null;
    if (repeatError) {
      setFieldError(repeatError);
      return;
    }
    setFieldError(null);
    setSaveError(false);
    if (editId && original?.series_id) {
      const ctx = { clubId, sport, timeZone, now: new Date(), id: editId };
      const beforeForm = formFromEvent(original, timeZone);
      const beforeBuilt = buildEventInput(beforeForm, ctx);
      if (beforeBuilt.ok) {
        const before: EditSnapshot = { form: beforeForm, input: beforeBuilt.input };
        const after: EditSnapshot = { form: formToSave, input: built.input };
        const patch = seriesPatchFrom(before, after);
        if (isEmptyPatch(patch)) {
          router.replace(`/event/${editId}` as Href);
          return;
        }
        // 진행자만 바꾼 경우: update_series는 출석·기록이 있으면 locked로 조용히 건너뛴다.
        // 이 일정 upsert는 locked를 보지 않으므로 진행자 저장이 반영된다 (CLU-170 A1).
        if (isFacilitatorsOnlyPatch(patch)) {
          setBusy(true);
          try {
            const id = await upsertEvent(built.input);
            router.replace(`/event/${id}` as Href);
          } catch {
            setSaveError(true);
          } finally {
            setBusy(false);
          }
          return;
        }
        setScopeAsk({ patch, items: changeItems(before, after, patch) });
        return;
      }
    }
    setBusy(true);
    try {
      if (repeating) {
        const res = await createSeries(
          buildSeriesInput(built.input, form.repeat, { startDate: form.startDate, startTime: form.startTime }),
        );
        const firstId = res.event_ids[0] as string;
        if (!editId) {
          await ensureMealItems(firstId);
          if (clubSettlement?.settlement_preset) {
            await applyEventSettlementPreset(firstId).catch(() => undefined);
          }
        }
        setSaved({ id: firstId, kind: form.kind, count: res.event_ids.length });
        return;
      }
      const id = await upsertEvent(built.input);
      if (!editId) {
        await ensureMealItems(id);
        if (clubSettlement?.settlement_preset) {
          await applyEventSettlementPreset(id).catch(() => undefined);
        }
      }
      if (editId) {
        router.replace(`/event/${id}` as Href);
      } else {
        setSaved({ id, kind: form.kind, count: 1 });
      }
    } catch {
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  async function saveScope(scope: SheetScope) {
    if (!editId || !scopeAsk || scope === 'cancelFollowing' || !clubId) return;
    setBusy(true);
    try {
      const result = await updateSeries(editId, scope, scopeAsk.patch);
      // locked 등으로 0건이면 성공처럼 돌리지 않는다. '이 일정만'은 upsert로 보강.
      if (result.updated === 0 && result.recreated === 0) {
        if (scope === 'this') {
          const built = buildEventInput(
            {
              ...form,
              facilitatorIds: facilitatorIdsForSave(form.facilitatorIds, members),
            },
            {
              clubId,
              sport,
              timeZone,
              now: new Date(),
              id: editId,
            },
          );
          if (!built.ok) {
            setScopeAsk(null);
            setSaveError(true);
            return;
          }
          await upsertEvent(built.input);
        } else {
          setScopeAsk(null);
          setSaveError(true);
          return;
        }
      }
      setScopeAsk(null);
      router.replace(`/event/${editId}` as Href);
    } catch {
      setScopeAsk(null);
      setSaveError(true);
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontFamily: fontFamily.regular,
    minHeight: theme.size.touchMin,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[3],
  } as const;
  const labelStyle = { ...theme.text.label, color: theme.colors.ink };
  const hintStyle = { ...theme.text.caption, color: theme.colors.inkMuted };
  const errorFor = (key: EventFormError) =>
    fieldError === key ? t(`events.editor.errors.${key}`) : undefined;
  const repeatError =
    fieldError === 'repeatDays' || fieldError === 'repeatUntil' || fieldError === 'repeatEmpty'
      ? t(`events.editor.errors.${fieldError}`)
      : undefined;
  const repeatInfo =
    !editId && form.repeat.freq !== 'none' ? repeatPreview(form.repeat, form.startDate, form.startTime) : null;
  const saveLabel = (() => {
    if (busy) return t('events.editor.saving');
    if (!editId && form.repeat.freq !== 'none') {
      if (!repeatInfo || repeatInfo.total === null) return t('events.repeat.ctaForever');
      return t(form.repeat.end === 'year' ? 'events.repeat.ctaYear' : 'events.repeat.ctaCount', {
        count: repeatInfo.total,
      });
    }
    return t('events.editor.save');
  })();

  if (saved) {
    const next = nextActionAfterSave(saved.kind, sport);
    const savedTitle =
      saved.count > 1
        ? t('events.editor.saved.seriesTitle', { count: saved.count })
        : t('events.editor.saved.title');
    return (
      <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3], backgroundColor: theme.colors.bg }}>
        <Card emphasized accessibilityLabel={savedTitle}>
          <View style={{ gap: theme.space[2] }}>
            <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
              {savedTitle}
            </Text>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t(`events.editor.saved.hint.${saved.kind}`)}
            </Text>
          </View>
        </Card>
        {next ? (
          <Button
            size="lg"
            label={t(`events.editor.saved.${next}`)}
            onPress={() => router.replace(`/event/${saved.id}/${next}` as Href)}
          />
        ) : null}
        <Button
          size="lg"
          variant={next ? 'secondary' : 'primary'}
          label={t('events.editor.saved.view')}
          onPress={() => router.replace(`/event/${saved.id}` as Href)}
        />
      </View>
    );
  }

  const title = editId ? t('events.editor.editTitle') : t('events.editor.title');

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace(editId ? (`/event/${editId}` as Href) : ('/events' as Href));
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={title}
        leading={{ kind: 'back', label: t('events.editor.back'), onPress: back }}
      />
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4], paddingBottom: theme.space[8] }}
      >
        {loadError ? <Banner tone="danger" message={t('events.editor.loadError')} /> : null}
        {saveError ? <Banner tone="danger" message={t('events.editor.error')} /> : null}

        {loading ? (
          <View style={{ gap: theme.space[3] }}>
            <Skeleton height={theme.size.touchMin} />
            <Skeleton height={theme.size.touchMin * 4} />
            <Skeleton height={theme.size.touchMin * 3} />
          </View>
        ) : (
          <>
            <View style={{ gap: theme.space[2] }}>
              <Text style={labelStyle}>{t('events.editor.kind')}</Text>
              <SegmentedControl
                accessibilityLabel={t('events.editor.kind')}
                options={[
                  { value: 'regular', label: t('events.kind.regular') },
                  { value: 'tournament', label: t('events.kind.tournament') },
                  { value: 'social', label: t('events.kind.social') },
                ]}
                value={form.kind}
                onChange={(v) => setForm((f) => withKind(f, v as EventKind))}
              />
              <Text style={hintStyle}>{t(`events.editor.kindHint.${form.kind}`)}</Text>
            </View>

            {clubSettlement?.settlement_preset ? (
              <View style={{ gap: theme.space[2] }}>
                <Text
                  style={{ ...theme.text.label, color: theme.colors.ink }}
                  accessibilityLabel={t('club.settings.settlement.event.badge', {
                    preset: t(
                      `club.settings.settlement.preset.${clubSettlement.settlement_preset}.title`,
                    ),
                  })}
                >
                  {t('club.settings.settlement.event.badge', {
                    preset: t(
                      `club.settings.settlement.preset.${clubSettlement.settlement_preset}.title`,
                    ),
                  })}
                </Text>
                {isAdmin && editId ? (
                  <Button
                    label={t('club.settings.settlement.event.override')}
                    variant="soft"
                    onPress={() => router.push(`/event/${editId}/items` as Href)}
                    accessibilityLabel={t('club.settings.settlement.event.override')}
                  />
                ) : null}
                {!editId ? (
                  <Text style={hintStyle}>{t('club.settings.settlement.presetHint')}</Text>
                ) : null}
              </View>
            ) : null}

            {!editId && form.kind === 'tournament' ? (
              <View style={{ gap: theme.space[2] }}>
                <Text style={labelStyle}>{t('settlement.editor.meals')}</Text>
                <Text style={hintStyle}>{t('settlement.editor.mealsHint')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                  <Chip
                    label={t('settlement.editor.addLunch')}
                    selected={addLunch}
                    onPress={() => setAddLunch((v) => !v)}
                    accessibilityLabel={t('settlement.editor.addLunch')}
                  />
                  <Chip
                    label={t('settlement.editor.addDinner')}
                    selected={addDinner}
                    onPress={() => setAddDinner((v) => !v)}
                    accessibilityLabel={t('settlement.editor.addDinner')}
                  />
                </View>
              </View>
            ) : null}

            <Card>
              <View style={{ gap: theme.space[3] }}>
                <SectionTitle>{t('events.editor.sectionBasic')}</SectionTitle>
                <Field label={t('events.editor.name')} error={errorFor('title')}>
                  <TextInput
                    value={form.title}
                    onChangeText={(v) => set('title', v)}
                    accessibilityLabel={t('events.editor.name')}
                    placeholder={t(`events.editor.namePlaceholder.${form.kind}`)}
                    placeholderTextColor={theme.colors.lineStrong}
                    maxLength={80}
                    style={inputStyle}
                  />
                </Field>
                <Field label={t('events.editor.start')} error={errorFor('start')}>
                  <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                    <View style={{ flex: 3 }}>
                      <DateField
                        value={form.startDate}
                        onChange={(v) => set('startDate', v)}
                        accessibilityLabel={t('events.editor.startDate')}
                        invalid={fieldError === 'start'}
                      />
                    </View>
                    <View style={{ flex: 2 }}>
                      <TimeField
                        value={form.startTime}
                        onChange={(v) => setForm((f) => withStartTime(f, v))}
                        accessibilityLabel={t('events.editor.startTime')}
                        invalid={fieldError === 'start'}
                      />
                    </View>
                  </View>
                </Field>
                <Field label={t('events.editor.endTime')} error={errorFor('endTime')}>
                  <TimeField
                    value={form.endTime}
                    onChange={(v) => set('endTime', v)}
                    accessibilityLabel={t('events.editor.endTime')}
                    placeholder={t('events.editor.endTimeEmpty')}
                    invalid={fieldError === 'endTime'}
                  />
                </Field>
                <View style={{ gap: theme.space[2] }}>
                  <Text style={labelStyle}>{t('events.editor.place')}</Text>
                  {placeChoices.length > 0 ? (
                    <PlaceChips
                      places={placeChoices}
                      selectedId={form.placeId}
                      onSelect={(p) => setForm((f) => withPlace(f, p))}
                    />
                  ) : null}
                  <Text style={hintStyle}>
                    {hasSavedPlaces ? t('events.editor.placeHint') : t('events.editor.placeNoSaved')}
                  </Text>
                </View>
                {form.placeId === null ? (
                  <>
                    <Field label={t('events.editor.placeName')}>
                      <TextInput
                        value={form.placeName}
                        onChangeText={(v) => set('placeName', v)}
                        accessibilityLabel={t('events.editor.placeName')}
                        maxLength={80}
                        style={inputStyle}
                      />
                    </Field>
                    <Field label={t('events.editor.placeUrl')} hint={t('events.editor.placeUrlHint')} error={errorFor('placeUrl')}>
                      <TextInput
                        value={form.placeUrl}
                        onChangeText={(v) => set('placeUrl', v)}
                        accessibilityLabel={t('events.editor.placeUrl')}
                        autoCapitalize="none"
                        keyboardType="url"
                        style={inputStyle}
                      />
                    </Field>
                  </>
                ) : null}
                {editId ? null : (
                  <RepeatSection
                    repeat={form.repeat}
                    startDate={form.startDate}
                    startTime={form.startTime}
                    sport={sport}
                    error={repeatError}
                    onChange={(r) => {
                      set('repeat', r);
                      if (repeatError) setFieldError(null);
                    }}
                  />
                )}
              </View>
            </Card>

            <Card>
              <View style={{ gap: theme.space[3] }}>
                <SectionTitle>{t('events.editor.sectionRsvp')}</SectionTitle>
                <Field label={t('events.editor.capacity')} hint={t('events.editor.capacityHint')} error={errorFor('capacity')}>
                  <TextInput
                    value={form.capacity}
                    onChangeText={(v) => set('capacity', v)}
                    keyboardType="number-pad"
                    accessibilityLabel={t('events.editor.capacity')}
                    style={inputStyle}
                  />
                </Field>
                <Field label={t('events.editor.deadline')} error={errorFor('deadline') ?? errorFor('deadlinePast')}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                    {(['dayBefore18', 'sameDay09', 'custom'] as const).map((p: DeadlinePreset) => (
                      <Chip
                        key={p}
                        label={t(`events.editor.deadlinePreset.${p}`)}
                        selected={form.deadlinePreset === p}
                        onPress={() => set('deadlinePreset', p)}
                      />
                    ))}
                  </View>
                  {form.deadlinePreset === 'custom' ? (
                    <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                      <View style={{ flex: 3 }}>
                        <DateField
                          value={form.deadlineDate}
                          onChange={(v) => set('deadlineDate', v)}
                          accessibilityLabel={t('events.editor.deadlineDate')}
                          placeholder={t('events.editor.deadlineNone')}
                          invalid={fieldError === 'deadline'}
                        />
                      </View>
                      <View style={{ flex: 2 }}>
                        <TimeField
                          value={form.deadlineTime}
                          onChange={(v) => set('deadlineTime', v)}
                          accessibilityLabel={t('events.editor.deadlineTime')}
                          placeholder={t('events.editor.timeEmpty')}
                          invalid={fieldError === 'deadline'}
                        />
                      </View>
                    </View>
                  ) : null}
                </Field>
              </View>
            </Card>

            {sport === 'golf' ? (
              <Card>
                <View style={{ gap: theme.space[3] }}>
                  <SectionTitle>{t('events.editor.sectionGolf')}</SectionTitle>
                  <View style={{ gap: theme.space[1] }}>
                    <Text style={labelStyle}>{t('events.editor.roundKind')}</Text>
                    <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                      {(['screen', 'field'] as const).map((k) => (
                        <Chip
                          key={k}
                          label={t(`events.editor.round.${k}`)}
                          selected={form.roundKind === k}
                          onPress={() => set('roundKind', form.roundKind === k ? null : k)}
                        />
                      ))}
                    </View>
                  </View>
                  <Field label={t('events.editor.course')}>
                    <TextInput
                      value={form.courseName}
                      onChangeText={(v) => set('courseName', v)}
                      accessibilityLabel={t('events.editor.course')}
                      maxLength={80}
                      style={inputStyle}
                    />
                    <Button label={t('golfVenues.open')} variant="soft" onPress={() => setVenueSheet(true)} />
                  </Field>
                  <Field label={t('events.editor.teeTime')} hint={t('events.editor.teeTimeHint')} error={errorFor('teeTime')}>
                    <TimeField
                      value={form.teeTime}
                      onChange={(v) => set('teeTime', v)}
                      accessibilityLabel={t('events.editor.teeTime')}
                      placeholder={t('events.editor.timeEmpty')}
                      invalid={fieldError === 'teeTime'}
                    />
                  </Field>
                </View>
              </Card>
            ) : null}

            <Card>
              <View style={{ gap: theme.space[2] }}>
                <SectionTitle>{t('events.editor.sectionFacilitators')}</SectionTitle>
                <Text style={hintStyle}>{t('events.editor.facilitatorsHint')}</Text>
                {clubId ? (
                  <FacilitatorMemberPicker
                    clubId={clubId}
                    clubName={clubName}
                    members={members}
                    selectedIds={form.facilitatorIds}
                    onChange={(ids) => set('facilitatorIds', ids)}
                  />
                ) : null}
              </View>
            </Card>
          </>
        )}
      </ScrollView>
      <BottomActionBar
        actions={[
          {
            label: saveLabel,
            onPress: () => void save(),
            disabled: busy || loading || loadError || !clubId,
          },
        ]}
      />
      {sport === 'golf' ? (
        <GolfVenueSheet
          visible={venueSheet}
          clubId={clubId}
          initialKind={form.roundKind ?? 'field'}
          onClose={() => setVenueSheet(false)}
          onPick={(pick) => {
            const mapUrl = pick.venue.map_url ?? kakaoMapUrl(pick.venue.name);
            setForm((f) =>
              withGolfVenue(f, { kind: pick.venue.kind, name: pick.venue.name, mapUrl }, pickLabel(pick)),
            );
            setVenueSheet(false);
          }}
        />
      ) : null}
      {editId && original?.series_id ? (
        <ScopeSheet
          visible={scopeAsk !== null}
          mode="edit"
          isSeries
          pivotDate={formFromEvent(original, timeZone).startDate}
          items={scopeAsk?.items ?? []}
          scopes={scopeAsk ? allowedScopes(scopeAsk.patch) : ['this']}
          countsFor={(scope) => (scope === 'cancelFollowing' ? null : scopeCounts(scopeEvents, editId, scope))}
          busy={busy}
          onClose={() => setScopeAsk(null)}
          onConfirm={(scope) => void saveScope(scope)}
        />
      ) : null}
    </View>
  );
}
