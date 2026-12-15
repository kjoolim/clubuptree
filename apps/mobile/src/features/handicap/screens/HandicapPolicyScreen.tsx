import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import {
  listHandicapPolicies,
  upsertHandicapPolicy,
  type HandicapPolicyRow,
} from '../api';

const DEFAULT_RULES = [
  { id: 'r60', label: '60세 이상', when: { age_gte: 60 }, adjust: { op: 'add', value: 2 } },
  { id: 'r70', label: '70세 이상', when: { age_gte: 70 }, adjust: { op: 'add', value: 4 } },
  { id: 'rf', label: '여성', when: { gender: 'female' }, adjust: { op: 'add', value: 5 } },
];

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
  const [rulesJson, setRulesJson] = useState(JSON.stringify(DEFAULT_RULES, null, 2));
  const [error, setError] = useState(false);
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
      setRulesJson(JSON.stringify(current.rules, null, 2));
    }
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onSave() {
    if (!activeClubId) return;
    setBusy(true);
    setError(false);
    try {
      const rules = JSON.parse(rulesJson) as unknown[];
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
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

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
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], paddingBottom: 120 }}>
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('handicap.policy.hint')}</Text>
        {error ? <Banner tone="danger" message={t('handicap.policy.error')} /> : null}

        <ListRow title={t('handicap.policy.name')} subtitle={name || '—'} />
        {isAdmin ? (
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t('handicap.policy.name')}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.line,
              borderRadius: theme.radius.md,
              padding: theme.space[3],
              fontFamily: fontFamily.regular,
              color: theme.colors.ink,
            }}
          />
        ) : null}

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('handicap.policy.combine')}</Text>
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

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('handicap.policy.ageBasis')}</Text>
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

        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('handicap.policy.rules')}</Text>
        <TextInput
          value={rulesJson}
          onChangeText={setRulesJson}
          editable={isAdmin}
          multiline
          numberOfLines={12}
          style={{
            minHeight: 200,
            borderWidth: 1,
            borderColor: theme.colors.line,
            borderRadius: theme.radius.md,
            padding: theme.space[3],
            fontFamily: fontFamily.regular,
            color: theme.colors.ink,
            textAlignVertical: 'top',
          }}
        />
      </ScrollView>
      {isAdmin ? (
        <BottomActionBar
          hint={busy ? '…' : undefined}
          actions={[{ label: t('handicap.policy.save'), onPress: () => void onSave(), variant: 'primary' }]}
        />
      ) : null}
    </View>
  );
}