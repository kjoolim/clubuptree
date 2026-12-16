import { useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { SegmentedControl } from '../../../ui/SegmentedControl';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { listClubMembers } from '../../club/membersApi';
import { getEventDetail } from '../../events/rsvpApi';
import {
  freezeHandicapSnapshot,
  getHandicapPreview,
  listHandicapPolicies,
  setEventHandicapPolicy,
  type HandicapPolicyRow,
  type HandicapPreviewRow,
} from '../api';

type OverrideState = Record<string, { value: string; reason: string }>;

export function TournamentHandicapsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id: eventId } = useLocalSearchParams<{ id: string }>();
  const [policies, setPolicies] = useState<HandicapPolicyRow[]>([]);
  const [policyId, setPolicyId] = useState<string | null>(null);
  const [rows, setRows] = useState<HandicapPreviewRow[]>([]);
  const [overrides, setOverrides] = useState<OverrideState>({});
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [notJoinedIds, setNotJoinedIds] = useState<Set<string>>(new Set());

  const reload = useCallback(async () => {
    if (!eventId) return;
    const detail = await getEventDetail(eventId);
    const clubId = detail.event.club_id;
    const list = await listHandicapPolicies(clubId);
    setPolicies(list);
    let selected = detail.event.handicap_policy_id ?? null;
    if (!selected) {
      selected = list.find((p) => p.is_default)?.id ?? list[0]?.id ?? null;
      if (selected) await setEventHandicapPolicy(eventId, selected);
    }
    setPolicyId(selected);
    const preview = selected ? await getHandicapPreview(eventId, selected) : [];
    setRows(preview);
    const map: Record<string, string> = {};
    for (const g of detail.going) map[g.user_id] = g.name;
    setNames(map);
    const members = await listClubMembers(clubId).catch(() => []);
    setNotJoinedIds(new Set(members.filter((m) => m.is_placeholder).map((m) => m.user_id)));
  }, [eventId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onPolicyChange(next: string) {
    if (!eventId) return;
    setPolicyId(next);
    setBusy(true);
    try {
      await setEventHandicapPolicy(eventId, next);
      setRows(await getHandicapPreview(eventId, next));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  async function onFreeze() {
    if (!eventId) return;
    setBusy(true);
    setError(false);
    try {
      const payload = Object.entries(overrides)
        .filter(([, o]) => o.value.trim() !== '')
        .map(([user_id, o]) => ({
          user_id,
          value: Number(o.value),
          reason: o.reason.trim() || undefined,
        }));
      await freezeHandicapSnapshot(eventId, payload);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const policyOptions = policies.map((p) => ({ value: p.id, label: p.name }));

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('handicap.event.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace((eventId ? `/event/${eventId}` : '/events') as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.user_id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('handicap.event.hint')}</Text>
            {error ? <Banner tone="danger" message={t('handicap.event.error')} /> : null}
            {policyId && policyOptions.length > 0 ? (
              <SegmentedControl
                accessibilityLabel={t('handicap.event.policy')}
                value={policyId}
                onChange={onPolicyChange}
                options={policyOptions}
              />
            ) : (
              <Banner tone="info" message={t('handicap.event.noPolicy')} />
            )}
          </View>
        }
        renderItem={({ item }) => {
          const applied = item.applied.map((a) => `${a.label}(+${a.delta})`).join(', ');
          const ov = overrides[item.user_id] ?? { value: '', reason: '' };
          return (
            <View style={{ gap: theme.space[2], marginBottom: theme.space[3] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
                <View style={{ flex: 1 }}>
                  <ListRow
                    title={names[item.user_id] ?? item.user_id.slice(0, 8)}
                    accessibilityLabel={
                      notJoinedIds.has(item.user_id)
                        ? `${names[item.user_id] ?? item.user_id.slice(0, 8)}, ${t('roster.badgeNotJoined')}`
                        : (names[item.user_id] ?? item.user_id.slice(0, 8))
                    }
                    subtitle={t('handicap.event.row', {
                      base: item.base,
                      final: item.final,
                      applied: applied || t('handicap.event.none'),
                    })}
                  />
                </View>
                {notJoinedIds.has(item.user_id) ? (
                  <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
                ) : null}
              </View>
              {item.warnings?.length ? (
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                  {item.warnings.join(' · ')}
                </Text>
              ) : null}
              <TextInput
                value={ov.value}
                onChangeText={(value) =>
                  setOverrides((prev) => ({ ...prev, [item.user_id]: { ...ov, value } }))
                }
                placeholder={t('handicap.event.overrideValue')}
                keyboardType="numeric"
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radius.md,
                  padding: theme.space[2],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
              <TextInput
                value={ov.reason}
                onChangeText={(reason) =>
                  setOverrides((prev) => ({ ...prev, [item.user_id]: { ...ov, reason } }))
                }
                placeholder={t('handicap.event.overrideReason')}
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radius.md,
                  padding: theme.space[2],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
            </View>
          );
        }}
      />
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          {
            label: t('handicap.event.freeze'),
            onPress: () => void onFreeze(),
            variant: 'primary',
          },
        ]}
      />
    </View>
  );
}