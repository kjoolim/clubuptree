import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Badge } from '../../../ui/Badge';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Toggle } from '../../../ui/Toggle';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listClubMembers } from '../../club/membersApi';
import { listClubDues, sendDuesReminders, setDuesPayment, upsertDuesItem } from '../api';

type Item = Awaited<ReturnType<typeof listClubDues>>[number];
type Payment = NonNullable<Item['payments']>[number];

export function DuesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [items, setItems] = useState<Item[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('30000');
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notJoinedIds, setNotJoinedIds] = useState<Set<string>>(new Set());

  const selected = selectedId ? (items.find((r) => r.id === selectedId) ?? null) : null;
  const payments: Payment[] = selected?.payments ?? [];

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const rows = await listClubDues(activeClubId);
    setItems(rows);
    const members = await listClubMembers(activeClubId).catch(() => []);
    setNotJoinedIds(new Set(members.filter((m) => m.is_placeholder).map((m) => m.user_id)));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onCreate() {
    if (!activeClubId || !title.trim()) return;
    setError(false);
    try {
      await upsertDuesItem({
        club_id: activeClubId,
        title: title.trim(),
        amount: Number(amount) || 0,
        currency: 'KRW',
      });
      setTitle('');
      await reload();
    } catch {
      setError(true);
    }
  }

  async function onToggle(userId: string, paid: boolean) {
    if (!selected) return;
    try {
      await setDuesPayment(selected.id, userId, paid);
      await reload();
    } catch {
      setError(true);
    }
  }

  async function onRemind() {
    if (!selected) return;
    try {
      const n = await sendDuesReminders(selected.id);
      setMessage(t('dues.reminded', { count: n }));
    } catch {
      setError(true);
    }
  }

  function onHeaderBack() {
    if (selectedId) {
      setSelectedId(null);
      return;
    }
    goBackOrReplace('/(tabs)/club' as Href);
  }

  if (selected) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
        <ScreenHeader
          title={selected.title}
          leading={{ kind: 'back', label: t('dues.back'), onPress: onHeaderBack }}
        />
        <FlatList
          contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 40 }}
          data={payments}
          keyExtractor={(item) => item.user_id}
          ListHeaderComponent={
            <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
              {error ? <Banner tone="danger" message={t('dues.error')} /> : null}
              {message ? <Banner tone="info" message={message} /> : null}
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                {t('dues.paidSummary', {
                  paid: selected.paid_count ?? 0,
                  total: selected.member_count ?? 0,
                  amount: selected.amount,
                })}
              </Text>
              <Button label={t('dues.remind')} variant="soft" onPress={() => void onRemind()} accessibilityLabel={t('dues.remind')} />
            </View>
          }
          ListEmptyComponent={
            <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('dues.empty')}</Text>
          }
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space[3] }}>
              <View style={{ flex: 1 }}>
                <ListRow
                  title={item.name}
                  accessibilityLabel={
                    notJoinedIds.has(item.user_id)
                      ? `${item.name}, ${t('roster.badgeNotJoined')}`
                      : item.name
                  }
                />
              </View>
              {notJoinedIds.has(item.user_id) ? (
                <Badge label={t('roster.badgeNotJoined')} variant="warning-soft" />
              ) : null}
              <Toggle
                value={item.paid}
                onValueChange={(v) => void onToggle(item.user_id, v)}
                accessibilityLabel={t('dues.toggle', { name: item.name })}
              />
            </View>
          )}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('dues.title')}
        leading={{ kind: 'back', label: t('me.back'), onPress: onHeaderBack }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 140 }}
        data={items}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            {error ? <Banner tone="danger" message={t('dues.error')} /> : null}
            {message ? <Banner tone="info" message={message} /> : null}
            <View style={{ gap: theme.space[2] }}>
              <TextInput
                accessibilityLabel={t('dues.itemTitle')}
                value={title}
                onChangeText={setTitle}
                placeholder={t('dues.itemTitle')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  padding: theme.space[3],
                }}
              />
              <TextInput
                accessibilityLabel={t('dues.amount')}
                value={amount}
                onChangeText={setAmount}
                keyboardType="number-pad"
                placeholder={t('dues.amount')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  padding: theme.space[3],
                }}
              />
              <Button label={t('dues.create')} onPress={() => void onCreate()} accessibilityLabel={t('dues.create')} />
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('dues.list')}</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('dues.empty')}</Text>
        }
        renderItem={({ item }) => (
          <ListRow
            title={item.title}
            subtitle={
              item.payments
                ? t('dues.paidSummary', {
                    paid: item.paid_count ?? 0,
                    total: item.member_count ?? 0,
                    amount: item.amount,
                  })
                : item.paid_by_me
                  ? t('dues.myPaid')
                  : t('dues.myUnpaid')
            }
            onPress={item.payments ? () => setSelectedId(item.id) : undefined}
            accessibilityLabel={item.title}
          />
        )}
      />
      <BottomActionBar
        actions={[{ label: t('dues.refresh'), onPress: () => void reload().catch(() => setError(true)), variant: 'secondary' }]}
      />
    </View>
  );
}
