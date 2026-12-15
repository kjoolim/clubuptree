import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Share, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { getAwardHistory, revokeAward, type AwardHistoryRow } from '../api';

function historyToCsv(rows: AwardHistoryRow[]) {
  const header = 'date,award,member,override_reason,next_eligible';
  const lines = rows.map((r) =>
    [
      r.granted_at,
      r.award_name,
      r.user_name,
      r.override_reason ?? '',
      r.next_eligible_at ?? '',
    ]
      .map((c) => `"${String(c).replace(/"/g, '""')}"`)
      .join(','),
  );
  return [header, ...lines].join('\n');
}

/** SCR-437 수상 이력 — 운영진 시상 취소 (T-048 / FR-H03) */
export function AwardHistoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const isAdmin = ['owner', 'admin'].includes(
    clubs.find((c) => c.id === activeClubId)?.role ?? '',
  );
  const [rows, setRows] = useState<AwardHistoryRow[]>([]);
  const [error, setError] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<AwardHistoryRow | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [revokeError, setRevokeError] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await getAwardHistory(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onExport() {
    await Share.share({ message: historyToCsv(rows), title: t('awards.history.exportTitle') });
  }

  function openRevoke(row: AwardHistoryRow) {
    setRevokeTarget(row);
    setReason('');
    setRevokeError(false);
  }

  function closeRevoke() {
    if (busy) return;
    setRevokeTarget(null);
    setReason('');
    setRevokeError(false);
  }

  async function confirmRevoke() {
    if (!revokeTarget || !reason.trim()) return;
    setBusy(true);
    setRevokeError(false);
    try {
      await revokeAward(revokeTarget.id, reason);
      setRevokeTarget(null);
      setReason('');
      setStatus(t('awards.history.revoked'));
      await reload();
    } catch {
      setRevokeError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('awards.history.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/(tabs)/club' as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 120 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[2], marginBottom: theme.space[2] }}>
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
              {isAdmin ? t('awards.history.hintAdmin') : t('awards.history.hint')}
            </Text>
            {error ? <Banner tone="danger" message={t('awards.history.error')} /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <ListRow
            title={`${item.award_name} · ${item.user_name}`}
            subtitle={t('awards.history.row', {
              date: new Date(item.granted_at).toLocaleDateString(),
              next:
                isAdmin && item.next_eligible_at
                  ? new Date(item.next_eligible_at).toLocaleDateString()
                  : '—',
            })}
            value={isAdmin ? t('awards.history.revoke') : undefined}
            onPress={isAdmin ? () => openRevoke(item) : undefined}
            accessibilityLabel={
              isAdmin
                ? t('awards.history.revokeRow', {
                    award: item.award_name,
                    name: item.user_name,
                  })
                : undefined
            }
          />
        )}
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
            {t('awards.history.empty')}
          </Text>
        }
      />
      <BottomActionBar
        status={status ? { text: status, tone: 'success' } : undefined}
        actions={[{ label: t('awards.history.export'), onPress: () => void onExport(), variant: 'secondary' }]}
      />
      <BottomSheet
        visible={revokeTarget != null}
        title={t('awards.history.revokeTitle')}
        closeLabel={t('awards.history.revokeClose')}
        onClose={closeRevoke}
      >
        {revokeTarget ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('awards.history.revokeHint', {
              award: revokeTarget.award_name,
              name: revokeTarget.user_name,
            })}
          </Text>
        ) : null}
        <View style={{ gap: theme.space[1] }}>
          <Text style={{ ...theme.text.label, color: theme.colors.ink }}>
            {t('awards.history.revokeReason')}
          </Text>
          <TextInput
            accessibilityLabel={t('awards.history.revokeReason')}
            value={reason}
            onChangeText={setReason}
            maxLength={200}
            placeholder={t('awards.history.revokeReasonPlaceholder')}
            placeholderTextColor={theme.colors.inkMuted}
            style={{
              borderWidth: 1,
              borderColor: theme.colors.lineStrong,
              backgroundColor: theme.colors.surface,
              color: theme.colors.ink,
              fontFamily: fontFamily.regular,
              minHeight: theme.size.touchMin,
              borderRadius: theme.radius.md,
              paddingHorizontal: theme.space[3],
            }}
          />
        </View>
        {revokeError ? <Banner tone="danger" message={t('awards.history.revokeError')} /> : null}
        <Button
          size="lg"
          variant="primary"
          label={t('awards.history.revokeConfirm')}
          disabled={busy || !reason.trim()}
          onPress={() => void confirmRevoke()}
        />
      </BottomSheet>
    </View>
  );
}
