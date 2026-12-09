import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, TextInput, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { getEventDetail } from '../../events/rsvpApi';
import {
  confirmAwards,
  listAwardTypes,
  previewAwards,
  type AwardPreviewRow,
  type AwardTypeRow,
} from '../api';

export function TournamentAwardsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id: eventId } = useLocalSearchParams<{ id: string }>();
  const [title, setTitle] = useState('');
  const [types, setTypes] = useState<AwardTypeRow[]>([]);
  const [rows, setRows] = useState<AwardPreviewRow[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [overrideReasons, setOverrideReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const typeById = useMemo(() => Object.fromEntries(types.map((x) => [x.id, x])), [types]);

  const reload = useCallback(async () => {
    if (!eventId) return;
    const detail = await getEventDetail(eventId);
    setTitle(detail.event.title);
    const map: Record<string, string> = {};
    for (const g of detail.going) map[g.user_id] = g.name;
    setNames(map);
    const clubTypes = await listAwardTypes(detail.event.club_id);
    setTypes(clubTypes);
    setRows(await previewAwards(eventId));
  }, [eventId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  function displayUser(userId: string | null) {
    if (!userId) return t('awards.preview.none');
    return names[userId] ?? userId.slice(0, 8);
  }

  async function onConfirm() {
    if (!eventId) return;
    setBusy(true);
    setError(false);
  setSaved(false);
    try {
      const grants = rows
        .filter((r) => r.user_id)
        .map((r) => ({
          award_type_id: r.award_type_id,
          user_id: r.user_id!,
          basis: r.basis,
        }));
      const overrides = Object.entries(overrideReasons)
        .filter(([, reason]) => reason.trim())
        .map(([awardTypeId, reason]) => {
          const row = rows.find((r) => r.award_type_id === awardTypeId);
          return {
            award_type_id: awardTypeId,
            user_id: row?.user_id ?? '',
            reason: reason.trim(),
          };
        })
        .filter((o) => o.user_id);
      await confirmAwards(eventId, grants, overrides);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.award_type_id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
            <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
              {title || t('awards.preview.title')}
            </Text>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.preview.hint')}</Text>
            {error ? <Banner tone="danger" message={t('awards.preview.error')} /> : null}
            {saved ? <Banner tone="info" message={t('awards.preview.confirmed')} /> : null}
          </View>
        }
        renderItem={({ item }) => {
          const label = typeById[item.award_type_id]?.name ?? item.award_type_id;
          const skipText = item.skipped
            .map((s) => t(`awards.skip.${s.reason}`, { name: displayUser(s.user_id) }))
            .join(' · ');
          const warnText = (item.warnings ?? []).join(', ');
          return (
            <View style={{ gap: theme.space[2], paddingVertical: theme.space[2], borderBottomWidth: 1, borderBottomColor: theme.colors.line }}>
              <ListRow title={label} subtitle={t('awards.preview.winner', { name: displayUser(item.user_id) })} />
              {skipText ? (
                <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted, fontSize: 12 }}>
                  {t('awards.preview.skipped')}: {skipText}
                </Text>
              ) : null}
              {warnText ? <Banner tone="warning" message={warnText} /> : null}
              <TextInput
                value={overrideReasons[item.award_type_id] ?? ''}
                onChangeText={(v) =>
                  setOverrideReasons((prev) => ({
                    ...prev,
                    [item.award_type_id]: v,
                  }))
                }
                placeholder={t('awards.preview.overrideReason')}
                style={{
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  borderRadius: theme.radius.md,
                  padding: theme.space[3],
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                }}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('awards.preview.empty')}</Text>
        }
      />
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[
          { label: t('awards.preview.refresh'), onPress: () => void reload().catch(() => setError(true)), variant: 'secondary' },
          { label: t('awards.preview.confirm'), onPress: () => void onConfirm(), variant: 'primary' },
        ]}
      />
    </View>
  );
}