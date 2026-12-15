import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listAwardTypes, upsertAwardType, type AwardTypeRow } from '../api';

const DEFAULT_CRITERIA = { metric: 'net', rank: 1 };
const DEFAULT_DEDUPE = { max_per_event: 1 };

export function AwardTypesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ['owner', 'admin'].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? '',
  );
  const [rows, setRows] = useState<AwardTypeRow[]>([]);
  const [name, setName] = useState('');
  const [method, setMethod] = useState<'rank' | 'stat' | 'manual'>('rank');
  const [priority, setPriority] = useState('100');
  const [groupKey, setGroupKey] = useState('');
  const [dedupeJson, setDedupeJson] = useState(JSON.stringify(DEFAULT_DEDUPE, null, 2));
  const [criteriaJson, setCriteriaJson] = useState(JSON.stringify(DEFAULT_CRITERIA, null, 2));
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listAwardTypes(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onSave() {
    if (!activeClubId) return;
    setBusy(true);
    setError(false);
    try {
      await upsertAwardType({
        club_id: activeClubId,
        name: name.trim() || t('awards.types.defaultName'),
        method,
        priority: Number(priority) || 100,
        group_key: groupKey.trim() || null,
        criteria: JSON.parse(criteriaJson) as Record<string, unknown>,
        dedupe: JSON.parse(dedupeJson) as Record<string, unknown>,
        active: true,
      });
      setName('');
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
        title={t('awards.types.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/club/settings' as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 140 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.types.hint')}</Text>
            {error ? <Banner tone="danger" message={t('awards.types.error')} /> : null}
            {isAdmin ? (
              <View style={{ gap: theme.space[2] }}>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder={t('awards.types.name')}
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('awards.types.method')}</Text>
                <SegmentedControl
                  value={method}
                  onChange={(v) => setMethod(v as typeof method)}
                  options={[
                    { value: 'rank', label: t('awards.types.methodRank') },
                    { value: 'stat', label: t('awards.types.methodStat') },
                    { value: 'manual', label: t('awards.types.methodManual') },
                  ]}
                />
                <TextInput
                  value={priority}
                  onChangeText={setPriority}
                  keyboardType="number-pad"
                  placeholder={t('awards.types.priority')}
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
                <TextInput
                  value={groupKey}
                  onChangeText={setGroupKey}
                  placeholder={t('awards.types.groupKey')}
                  style={{
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                  }}
                />
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('awards.types.criteria')}</Text>
                <TextInput
                  value={criteriaJson}
                  onChangeText={setCriteriaJson}
                  multiline
                  numberOfLines={4}
                  style={{
                    minHeight: 90,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                    textAlignVertical: 'top',
                  }}
                />
                <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('awards.types.dedupe')}</Text>
                <TextInput
                  value={dedupeJson}
                  onChangeText={setDedupeJson}
                  multiline
                  numberOfLines={6}
                  style={{
                    minHeight: 120,
                    borderWidth: 1,
                    borderColor: theme.colors.line,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                    textAlignVertical: 'top',
                  }}
                />
              </View>
            ) : null}
            <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('awards.types.list')}</Text>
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
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.types.empty')}</Text>
        }
      />
      {isAdmin ? (
        <BottomActionBar
          hint={busy ? '…' : undefined}
          actions={[{ label: t('awards.types.save'), onPress: () => void onSave(), variant: 'primary' }]}
        />
      ) : null}
    </View>
  );
}