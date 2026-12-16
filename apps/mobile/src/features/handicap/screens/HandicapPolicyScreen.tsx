import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { Card } from '../../../ui/Card';
import { Chip } from '../../../ui/Chip';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { Toggle } from '../../../ui/Toggle';
import { useTheme, type Theme } from '../../../ui/theme';
import { useClubStore } from '../../club/clubStore';
import { isPlatformAdmin } from '../../platform/api';
import {
  listHandicapPolicies,
  upsertHandicapPolicy,
  type HandicapPolicyRow,
} from '../api';
import {
  DEFAULT_HANDICAP_RULES,
  HANDICAP_RULE_PRESETS,
  draftsToRules,
  emptyRuleDraft,
  isHandicapFormError,
  parseHandicapRulesJson,
  ruleToDraft,
  rulesToDrafts,
  rulesToJson,
  type HandicapGender,
  type HandicapRuleDraft,
} from '../policyForm';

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

/** SCR-435 핸디 정책 편집 (FR-B16). 규칙은 일반 폼, JSON은 플랫폼 관리자만 */
export function HandicapPolicyScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ['owner', 'admin'].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? '',
  );
  const [policy, setPolicy] = useState<HandicapPolicyRow | null>(null);
  const [name, setName] = useState('');
  const [combine, setCombine] = useState<'sum' | 'best_one'>('sum');
  const [ageBasis, setAgeBasis] = useState<'year_end' | 'event_date'>('year_end');
  const [drafts, setDrafts] = useState<HandicapRuleDraft[]>(() =>
    rulesToDrafts(DEFAULT_HANDICAP_RULES),
  );
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [rulesJson, setRulesJson] = useState(rulesToJson(DEFAULT_HANDICAP_RULES));
  const [error, setError] = useState(false);
  const [validation, setValidation] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const rows = await listHandicapPolicies(activeClubId);
    const current = rows.find((r) => r.is_default) ?? rows[0] ?? null;
    setPolicy(current);
    if (current) {
      setName(current.name);
      setCombine(current.combine);
      setAgeBasis(current.age_basis);
      setDrafts(rulesToDrafts(current.rules));
      setRulesJson(JSON.stringify(current.rules, null, 2));
    } else {
      setDrafts(rulesToDrafts(DEFAULT_HANDICAP_RULES));
      setRulesJson(rulesToJson(DEFAULT_HANDICAP_RULES));
    }
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  useEffect(() => {
    void isPlatformAdmin()
      .then(setPlatformAdmin)
      .catch(() => setPlatformAdmin(false));
  }, []);

  function updateDraft(key: string, patch: Partial<HandicapRuleDraft>) {
    setDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function addPreset(rule: (typeof HANDICAP_RULE_PRESETS)[number]) {
    setDrafts((prev) => {
      const exists = prev.some((row) => row.id === rule.id);
      const nextRule = exists ? { ...rule, id: `${rule.id}-${prev.length + 1}` } : rule;
      return [...prev, ruleToDraft(nextRule, `${nextRule.id}-${prev.length}`)];
    });
  }

  async function onSave() {
    if (!activeClubId) return;
    setBusy(true);
    setError(false);
    setValidation(false);
    try {
      const rules =
        platformAdmin && advanced
          ? parseHandicapRulesJson(rulesJson)
          : draftsToRules(drafts);
      await upsertHandicapPolicy({
        club_id: activeClubId,
        id: policy?.id,
        name: name.trim() || t('handicap.policy.defaultName'),
        base: policy?.base ?? 'club_screen',
        combine,
        min_value: policy?.min_value ?? 0,
        max_value: policy?.max_value ?? 36,
        rounding: policy?.rounding ?? 'round',
        age_basis: ageBasis,
        rules,
        is_default: true,
      });
      await reload();
    } catch (err) {
      if (isHandicapFormError(err)) {
        setValidation(true);
      } else {
        setError(true);
      }
    } finally {
      setBusy(false);
    }
  }

  const genders: { value: HandicapGender; label: string }[] = [
    { value: '', label: t('handicap.policy.genderAny') },
    { value: 'male', label: t('handicap.policy.genderMale') },
    { value: 'female', label: t('handicap.policy.genderFemale') },
    { value: 'other', label: t('handicap.policy.genderOther') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('handicap.policy.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/club/settings' as Href),
        }}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: theme.space[8] + theme.size.buttonLg,
        }}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('handicap.policy.hint')}
        </Text>
        {error ? <Banner tone="danger" message={t('handicap.policy.error')} /> : null}
        {validation ? <Banner tone="danger" message={t('handicap.policy.validation')} /> : null}

        {isAdmin ? (
          <TextInput
            accessibilityLabel={t('handicap.policy.name')}
            value={name}
            onChangeText={setName}
            placeholder={t('handicap.policy.name')}
            placeholderTextColor={theme.colors.inkMuted}
            style={fieldStyle(theme)}
          />
        ) : (
          <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
            {name || t('handicap.policy.defaultName')}
          </Text>
        )}

        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
          {t('handicap.policy.combine')}
        </Text>
        <SegmentedControl
          accessibilityLabel={t('handicap.policy.combine')}
          value={combine}
          onChange={(v) => setCombine(v as 'sum' | 'best_one')}
          disabled={!isAdmin}
          options={[
            { value: 'sum', label: t('handicap.policy.combineSum') },
            { value: 'best_one', label: t('handicap.policy.combineBest') },
          ]}
        />

        <Text style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}>
          {t('handicap.policy.ageBasis')}
        </Text>
        <SegmentedControl
          accessibilityLabel={t('handicap.policy.ageBasis')}
          value={ageBasis}
          onChange={(v) => setAgeBasis(v as 'year_end' | 'event_date')}
          disabled={!isAdmin}
          options={[
            { value: 'year_end', label: t('handicap.policy.ageYearEnd') },
            { value: 'event_date', label: t('handicap.policy.ageEvent') },
          ]}
        />

        <Text
          accessibilityRole="header"
          style={{ ...theme.text.bodyStrong, color: theme.colors.ink }}
        >
          {t('handicap.policy.rules')}
        </Text>
        {isAdmin ? (
          <View style={{ gap: theme.space[2] }}>
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t('handicap.policy.presets')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
              {HANDICAP_RULE_PRESETS.map((preset) => (
                <Chip
                  key={preset.id}
                  label={preset.label}
                  accessibilityLabel={t('handicap.policy.presetAdd', { label: preset.label })}
                  onPress={() => addPreset(preset)}
                />
              ))}
            </View>
          </View>
        ) : null}

        {drafts.map((row, index) => (
          <Card key={row.key} accessibilityLabel={t('handicap.policy.ruleCard', { n: index + 1 })}>
            <View style={{ gap: theme.space[2] }}>
              <TextInput
                accessibilityLabel={t('handicap.policy.ruleLabel', { n: index + 1 })}
                value={row.label}
                onChangeText={(label) => updateDraft(row.key, { label })}
                editable={isAdmin}
                placeholder={t('handicap.policy.ruleLabel', { n: index + 1 })}
                placeholderTextColor={theme.colors.inkMuted}
                style={fieldStyle(theme)}
              />
              <TextInput
                accessibilityLabel={t('handicap.policy.ageGte', { n: index + 1 })}
                value={row.ageGte}
                onChangeText={(ageGte) => updateDraft(row.key, { ageGte })}
                editable={isAdmin}
                keyboardType="number-pad"
                placeholder={t('handicap.policy.ageGte', { n: index + 1 })}
                placeholderTextColor={theme.colors.inkMuted}
                style={fieldStyle(theme)}
              />
              <TextInput
                accessibilityLabel={t('handicap.policy.ageLt', { n: index + 1 })}
                value={row.ageLt}
                onChangeText={(ageLt) => updateDraft(row.key, { ageLt })}
                editable={isAdmin}
                keyboardType="number-pad"
                placeholder={t('handicap.policy.ageLt', { n: index + 1 })}
                placeholderTextColor={theme.colors.inkMuted}
                style={fieldStyle(theme)}
              />
              <View
                accessibilityLabel={t('handicap.policy.gender', { n: index + 1 })}
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
              >
                {genders.map((g) => (
                  <Chip
                    key={g.value || 'any'}
                    label={g.label}
                    selected={row.gender === g.value}
                    disabled={!isAdmin}
                    accessibilityLabel={t('handicap.policy.genderChip', {
                      n: index + 1,
                      label: g.label,
                    })}
                    onPress={() => updateDraft(row.key, { gender: g.value })}
                  />
                ))}
              </View>
              <TextInput
                accessibilityLabel={t('handicap.policy.tag', { n: index + 1 })}
                value={row.tag}
                onChangeText={(tag) => updateDraft(row.key, { tag })}
                editable={isAdmin}
                placeholder={t('handicap.policy.tag', { n: index + 1 })}
                placeholderTextColor={theme.colors.inkMuted}
                style={fieldStyle(theme)}
              />
              <SegmentedControl
                accessibilityLabel={t('handicap.policy.adjust', { n: index + 1 })}
                value={row.op}
                onChange={(v) => updateDraft(row.key, { op: v as 'add' | 'set' })}
                disabled={!isAdmin}
                options={[
                  { value: 'add', label: t('handicap.policy.adjustAddN', { n: index + 1 }) },
                  { value: 'set', label: t('handicap.policy.adjustSetN', { n: index + 1 }) },
                ]}
              />
              <TextInput
                accessibilityLabel={t('handicap.policy.adjustValue', { n: index + 1 })}
                value={row.value}
                onChangeText={(value) => updateDraft(row.key, { value })}
                editable={isAdmin}
                keyboardType="decimal-pad"
                placeholder={t('handicap.policy.adjustValue', { n: index + 1 })}
                placeholderTextColor={theme.colors.inkMuted}
                style={fieldStyle(theme)}
              />
              {isAdmin ? (
                <Button
                  label={t('handicap.policy.deleteRule')}
                  accessibilityLabel={t('handicap.policy.deleteRuleN', { n: index + 1 })}
                  variant="danger-text"
                  onPress={() => setDrafts((prev) => prev.filter((r) => r.key !== row.key))}
                />
              ) : null}
            </View>
          </Card>
        ))}

        {isAdmin ? (
          <Button
            label={t('handicap.policy.addRule')}
            variant="secondary"
            onPress={() => setDrafts((prev) => [...prev, emptyRuleDraft(prev)])}
          />
        ) : null}

        {isAdmin && platformAdmin ? (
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
                {t('handicap.policy.advancedMode')}
              </Text>
              <Toggle
                value={advanced}
                onValueChange={(next) => {
                  setAdvanced(next);
                  if (next) {
                    try {
                      setRulesJson(rulesToJson(draftsToRules(drafts)));
                    } catch {
                      /* 폼이 덜 채워져 있으면 기존 JSON을 유지 */
                    }
                  } else {
                    try {
                      setDrafts(rulesToDrafts(parseHandicapRulesJson(rulesJson)));
                    } catch {
                      setValidation(true);
                    }
                  }
                }}
                accessibilityLabel={t('handicap.policy.advancedMode')}
              />
            </View>
            {advanced ? (
              <TextInput
                accessibilityLabel={t('handicap.policy.jsonRules')}
                value={rulesJson}
                onChangeText={setRulesJson}
                multiline
                numberOfLines={12}
                style={{
                  ...fieldStyle(theme),
                  minHeight: theme.size.touchMin * 4,
                  textAlignVertical: 'top',
                }}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      {isAdmin ? (
        <BottomActionBar
          hint={busy ? t('handicap.policy.saving') : undefined}
          actions={[
            {
              label: t('handicap.policy.save'),
              onPress: () => void onSave(),
              variant: 'primary',
            },
          ]}
        />
      ) : null}
    </View>
  );
}
