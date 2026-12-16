import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Chip } from '../../../ui/Chip';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { Toggle } from '../../../ui/Toggle';
import { useTheme, type Theme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { isPlatformAdmin } from '../../platform/api';
import { listAwardTypes, upsertAwardType, type AwardTypeRow } from '../api';
import {
  AWARD_TYPE_PRESETS,
  DEFAULT_AWARD_CRITERIA,
  DEFAULT_AWARD_DEDUPE,
  criteriaDedupeToDraft,
  defaultAwardFormDraft,
  draftToCriteria,
  draftToDedupe,
  isAwardFormError,
  objectToJson,
  parseAwardCriteriaJson,
  parseAwardDedupeJson,
  type AwardCooldownUnit,
  type AwardMethod,
  type AwardTypeFormDraft,
} from '../awardTypeForm';

function fieldStyle(theme: Theme) {
  return {
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    padding: theme.space[3],
    ...theme.text.body,
    color: theme.colors.ink,
    backgroundColor: theme.colors.surface,
  };
}

/** SCR-436 시상 항목 관리 (FR-H01, H02). 기준·중복 방지는 일반 폼, JSON은 플랫폼 관리자만 */
export function AwardTypesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ['owner', 'admin'].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? '',
  );
  const [rows, setRows] = useState<AwardTypeRow[]>([]);
  const [name, setName] = useState('');
  const [method, setMethod] = useState<AwardMethod>('rank');
  const [priority, setPriority] = useState('100');
  const [groupKey, setGroupKey] = useState('');
  const [form, setForm] = useState<AwardTypeFormDraft>(() => defaultAwardFormDraft());
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [criteriaJson, setCriteriaJson] = useState(objectToJson(DEFAULT_AWARD_CRITERIA));
  const [dedupeJson, setDedupeJson] = useState(objectToJson(DEFAULT_AWARD_DEDUPE));
  const [error, setError] = useState(false);
  const [validation, setValidation] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listAwardTypes(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  useEffect(() => {
    void isPlatformAdmin()
      .then(setPlatformAdmin)
      .catch(() => setPlatformAdmin(false));
  }, []);

  function patchForm(patch: Partial<AwardTypeFormDraft>) {
    setForm((prev) => ({ ...prev, ...patch }));
  }

  function applyPreset(preset: (typeof AWARD_TYPE_PRESETS)[number]) {
    setName(t(preset.nameKey));
    setMethod(preset.method);
    setPriority(String(preset.priority));
    setGroupKey(preset.groupKey);
    setForm(criteriaDedupeToDraft(preset.criteria, preset.dedupe));
    setCriteriaJson(objectToJson(preset.criteria));
    setDedupeJson(objectToJson(preset.dedupe));
  }

  async function onSave() {
    if (!activeClubId) return;
    setBusy(true);
    setError(false);
    setValidation(false);
    try {
      const criteria =
        platformAdmin && advanced
          ? parseAwardCriteriaJson(method, criteriaJson)
          : draftToCriteria(method, form);
      const dedupe =
        platformAdmin && advanced ? parseAwardDedupeJson(dedupeJson) : draftToDedupe(form);
      await upsertAwardType({
        club_id: activeClubId,
        name: name.trim() || t('awards.types.defaultName'),
        method,
        priority: Number(priority) || 100,
        group_key: groupKey.trim() || null,
        criteria,
        dedupe,
        active: true,
      });
      setName('');
      setForm(defaultAwardFormDraft());
      setCriteriaJson(objectToJson(DEFAULT_AWARD_CRITERIA));
      setDedupeJson(objectToJson(DEFAULT_AWARD_DEDUPE));
      await reload();
    } catch (err) {
      if (isAwardFormError(err)) {
        setValidation(true);
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  const cooldownUnits: { value: AwardCooldownUnit; label: string }[] = [
    { value: 'months', label: t('awards.types.cooldownMonths') },
    { value: 'days', label: t('awards.types.cooldownDays') },
    { value: 'season', label: t('awards.types.cooldownSeason') },
    { value: 'year', label: t('awards.types.cooldownYear') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('awards.types.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/club/settings' as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[2],
          paddingBottom: theme.space[8] + theme.size.buttonLg,
        }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
              {t('awards.types.hint')}
            </Text>
            {error ? <Banner tone="danger" message={t('awards.types.error')} /> : null}
            {validation ? <Banner tone="danger" message={t('awards.types.validation')} /> : null}
            {isAdmin ? (
              <View style={{ gap: theme.space[2] }}>
                <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                  {t('awards.types.presets')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                  {AWARD_TYPE_PRESETS.map((preset) => (
                    <Chip
                      key={preset.id}
                      label={t(preset.nameKey)}
                      accessibilityLabel={t('awards.types.presetApply', {
                        label: t(preset.nameKey),
                      })}
                      onPress={() => applyPreset(preset)}
                    />
                  ))}
                </View>
                <TextInput
                  accessibilityLabel={t('awards.types.name')}
                  value={name}
                  onChangeText={setName}
                  placeholder={t('awards.types.name')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={fieldStyle(theme)}
                />
                <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                  {t('awards.types.method')}
                </Text>
                <SegmentedControl
                  accessibilityLabel={t('awards.types.method')}
                  value={method}
                  onChange={(v) => setMethod(v as AwardMethod)}
                  options={[
                    { value: 'rank', label: t('awards.types.methodRank') },
                    { value: 'stat', label: t('awards.types.methodStat') },
                    { value: 'manual', label: t('awards.types.methodManual') },
                  ]}
                />
                {method === 'rank' ? (
                  <>
                    <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
                      {t('awards.types.criteriaMetric')}
                    </Text>
                    <SegmentedControl
                      accessibilityLabel={t('awards.types.criteriaMetric')}
                      value={form.metric}
                      onChange={(v) => patchForm({ metric: v as 'gross' | 'net' })}
                      options={[
                        { value: 'gross', label: t('awards.types.metricGross') },
                        { value: 'net', label: t('awards.types.metricNet') },
                      ]}
                    />
                    <TextInput
                      accessibilityLabel={t('awards.types.criteriaRank')}
                      value={form.rank}
                      onChangeText={(rank) => patchForm({ rank })}
                      keyboardType="number-pad"
                      placeholder={t('awards.types.criteriaRank')}
                      placeholderTextColor={theme.colors.inkMuted}
                      style={fieldStyle(theme)}
                    />
                  </>
                ) : null}
                {method === 'stat' ? (
                  <>
                    <TextInput
                      accessibilityLabel={t('awards.types.criteriaStat')}
                      value={form.stat}
                      onChangeText={(stat) => patchForm({ stat })}
                      placeholder={t('awards.types.criteriaStat')}
                      placeholderTextColor={theme.colors.inkMuted}
                      style={fieldStyle(theme)}
                    />
                    <SegmentedControl
                      accessibilityLabel={t('awards.types.criteriaOrder')}
                      value={form.order}
                      onChange={(v) => patchForm({ order: v as 'asc' | 'desc' })}
                      options={[
                        { value: 'desc', label: t('awards.types.orderDesc') },
                        { value: 'asc', label: t('awards.types.orderAsc') },
                      ]}
                    />
                  </>
                ) : null}
                <TextInput
                  accessibilityLabel={t('awards.types.priority')}
                  value={priority}
                  onChangeText={setPriority}
                  keyboardType="number-pad"
                  placeholder={t('awards.types.priority')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={fieldStyle(theme)}
                />
                <TextInput
                  accessibilityLabel={t('awards.types.groupKey')}
                  value={groupKey}
                  onChangeText={setGroupKey}
                  placeholder={t('awards.types.groupKey')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={fieldStyle(theme)}
                />
                <Text
                  accessibilityRole="header"
                  style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
                >
                  {t('awards.types.dedupe')}
                </Text>
                <TextInput
                  accessibilityLabel={t('awards.types.maxPerEvent')}
                  value={form.maxPerEvent}
                  onChangeText={(maxPerEvent) => patchForm({ maxPerEvent })}
                  keyboardType="number-pad"
                  placeholder={t('awards.types.maxPerEvent')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={fieldStyle(theme)}
                />
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: theme.size.touchMin,
                  }}
                >
                  <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                    {t('awards.types.cooldown')}
                  </Text>
                  <Toggle
                    value={form.cooldownOn}
                    onValueChange={(cooldownOn) => patchForm({ cooldownOn })}
                    accessibilityLabel={t('awards.types.cooldown')}
                  />
                </View>
                {form.cooldownOn ? (
                  <>
                    <View
                      accessibilityLabel={t('awards.types.cooldownUnit')}
                      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
                    >
                      {cooldownUnits.map((u) => (
                        <Chip
                          key={u.value}
                          label={u.label}
                          selected={form.cooldownUnit === u.value}
                          accessibilityLabel={t('awards.types.cooldownUnitChip', { label: u.label })}
                          onPress={() => patchForm({ cooldownUnit: u.value })}
                        />
                      ))}
                    </View>
                    {form.cooldownUnit === 'months' || form.cooldownUnit === 'days' ? (
                      <TextInput
                        accessibilityLabel={t('awards.types.cooldownValue')}
                        value={form.cooldownValue}
                        onChangeText={(cooldownValue) => patchForm({ cooldownValue })}
                        keyboardType="number-pad"
                        placeholder={t('awards.types.cooldownValue')}
                        placeholderTextColor={theme.colors.inkMuted}
                        style={fieldStyle(theme)}
                      />
                    ) : null}
                  </>
                ) : null}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: theme.size.touchMin,
                  }}
                >
                  <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                    {t('awards.types.groupOnce')}
                  </Text>
                  <Toggle
                    value={form.groupOnce}
                    onValueChange={(groupOnce) => patchForm({ groupOnce })}
                    accessibilityLabel={t('awards.types.groupOnce')}
                  />
                </View>
                <TextInput
                  accessibilityLabel={t('awards.types.maxPerYear')}
                  value={form.maxPerYear}
                  onChangeText={(maxPerYear) => patchForm({ maxPerYear })}
                  keyboardType="number-pad"
                  placeholder={t('awards.types.maxPerYear')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={fieldStyle(theme)}
                />
                {platformAdmin ? (
                  <View style={{ gap: theme.space[2] }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        minHeight: theme.size.touchMin,
                      }}
                    >
                      <Text style={{ ...theme.text.body, color: theme.colors.ink, flex: 1 }}>
                        {t('awards.types.advancedMode')}
                      </Text>
                      <Toggle
                        value={advanced}
                        onValueChange={(next) => {
                          setAdvanced(next);
                          if (next) {
                            try {
                              setCriteriaJson(objectToJson(draftToCriteria(method, form)));
                              setDedupeJson(objectToJson(draftToDedupe(form)));
                            } catch {
                              /* keep json */
                            }
                          } else {
                            try {
                              setForm(
                                criteriaDedupeToDraft(
                                  parseAwardCriteriaJson(method, criteriaJson),
                                  parseAwardDedupeJson(dedupeJson),
                                ),
                              );
                            } catch {
                              setValidation(true);
                            }
                          }
                        }}
                        accessibilityLabel={t('awards.types.advancedMode')}
                      />
                    </View>
                    {advanced ? (
                      <>
                        <TextInput
                          accessibilityLabel={t('awards.types.jsonCriteria')}
                          value={criteriaJson}
                          onChangeText={setCriteriaJson}
                          multiline
                          style={{
                            ...fieldStyle(theme),
                            minHeight: theme.size.touchMin * 2,
                            textAlignVertical: 'top',
                          }}
                        />
                        <TextInput
                          accessibilityLabel={t('awards.types.jsonDedupe')}
                          value={dedupeJson}
                          onChangeText={setDedupeJson}
                          multiline
                          style={{
                            ...fieldStyle(theme),
                            minHeight: theme.size.touchMin * 2,
                            textAlignVertical: 'top',
                          }}
                        />
                      </>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}
            <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
              {t('awards.types.list')}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={t('awards.types.row', {
              method: item.method,
              priority: item.priority,
              group: item.group_key ?? '—',
            })}
          />
        )}
        ListEmptyComponent={
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('awards.types.empty')}
          </Text>
        }
      />
      {isAdmin ? (
        <BottomActionBar
          hint={busy ? t('awards.types.saving') : undefined}
          actions={[
            { label: t('awards.types.save'), onPress: () => void onSave(), variant: 'primary' },
          ]}
        />
      ) : null}
    </View>
  );
}
