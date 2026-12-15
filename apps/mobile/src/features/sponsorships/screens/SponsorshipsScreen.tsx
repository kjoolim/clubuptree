import { type Href } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Share, Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import {
  addSponsorship,
  clubFinanceSummary,
  deleteSponsorship,
  listClubSponsorships,
  sponsorshipsToCsv,
} from '../api';

type Row = Awaited<ReturnType<typeof listClubSponsorships>>[number];

export function SponsorshipsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const year = new Date().getFullYear();
  const [rows, setRows] = useState<Row[]>([]);
  const [finance, setFinance] = useState<Awaited<ReturnType<typeof clubFinanceSummary>> | null>(null);
  const [sponsorName, setSponsorName] = useState('');
  const [amount, setAmount] = useState('');
  const [item, setItem] = useState('');
  const [kind, setKind] = useState<'cash' | 'goods'>('cash');
  const [visibility, setVisibility] = useState<'admins' | 'members'>('admins');
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    const [list, fin] = await Promise.all([
      listClubSponsorships(activeClubId, year),
      clubFinanceSummary(activeClubId, year),
    ]);
    setRows(list);
    setFinance(fin);
  }, [activeClubId, year]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function onCreate() {
    if (!activeClubId) return;
    setError(false);
    try {
      await addSponsorship({
        club_id: activeClubId,
        sponsor_name: sponsorName.trim() || null,
        kind,
        amount: kind === 'cash' ? Number(amount) || null : null,
        item: kind === 'goods' ? item.trim() || null : null,
        received_on: new Date().toISOString().slice(0, 10),
        visibility,
      });
      setSponsorName('');
      setAmount('');
      setItem('');
      await reload();
    } catch {
      setError(true);
    }
  }

  async function onDelete(id: string) {
    try {
      await deleteSponsorship(id);
      await reload();
    } catch {
      setError(true);
    }
  }

  async function onExport() {
    try {
      const csv = sponsorshipsToCsv(rows);
      await Share.share({ message: csv, title: t('sponsorships.exportTitle') });
      setMessage(t('sponsorships.exported'));
    } catch {
      setError(true);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('sponsorships.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/(tabs)/club' as Href),
        }}
      />
      <FlatList
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], paddingBottom: 140 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], marginBottom: theme.space[2] }}>
            {error ? <Banner tone="danger" message={t('sponsorships.error')} /> : null}
            {message ? <Banner tone="info" message={message} /> : null}

            {finance ? (
              <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
                {t('sponsorships.finance', {
                  year,
                  dues: finance.dues_collected,
                  cash: finance.sponsorship_cash,
                  goods: finance.sponsorship_goods_count,
                })}
              </Text>
            ) : null}

            <View style={{ gap: theme.space[2] }}>
              <TextInput
                accessibilityLabel={t('sponsorships.sponsorName')}
                value={sponsorName}
                onChangeText={setSponsorName}
                placeholder={t('sponsorships.sponsorName')}
                placeholderTextColor={theme.colors.inkMuted}
                style={{
                  fontFamily: fontFamily.regular,
                  color: theme.colors.ink,
                  backgroundColor: theme.colors.surface,
                  borderRadius: theme.radius.md,
                  padding: theme.space[3],
                }}
              />
              <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                <Button
                  label={t('sponsorships.kindCash')}
                  variant={kind === 'cash' ? 'primary' : 'secondary'}
                  onPress={() => setKind('cash')}
                  accessibilityLabel={t('sponsorships.kindCash')}
                />
                <Button
                  label={t('sponsorships.kindGoods')}
                  variant={kind === 'goods' ? 'primary' : 'secondary'}
                  onPress={() => setKind('goods')}
                  accessibilityLabel={t('sponsorships.kindGoods')}
                />
              </View>
              {kind === 'cash' ? (
                <TextInput
                  accessibilityLabel={t('sponsorships.amount')}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="number-pad"
                  placeholder={t('sponsorships.amount')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={{
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                  }}
                />
              ) : (
                <TextInput
                  accessibilityLabel={t('sponsorships.item')}
                  value={item}
                  onChangeText={setItem}
                  placeholder={t('sponsorships.item')}
                  placeholderTextColor={theme.colors.inkMuted}
                  style={{
                    fontFamily: fontFamily.regular,
                    color: theme.colors.ink,
                    backgroundColor: theme.colors.surface,
                    borderRadius: theme.radius.md,
                    padding: theme.space[3],
                  }}
                />
              )}
              <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                <Button
                  label={t('sponsorships.visAdmins')}
                  variant={visibility === 'admins' ? 'primary' : 'secondary'}
                  onPress={() => setVisibility('admins')}
                  accessibilityLabel={t('sponsorships.visAdmins')}
                />
                <Button
                  label={t('sponsorships.visMembers')}
                  variant={visibility === 'members' ? 'primary' : 'secondary'}
                  onPress={() => setVisibility('members')}
                  accessibilityLabel={t('sponsorships.visMembers')}
                />
              </View>
              <Button label={t('sponsorships.create')} onPress={() => void onCreate()} accessibilityLabel={t('sponsorships.create')} />
              <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('sponsorships.list')}</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('sponsorships.empty')}</Text>
        }
        renderItem={({ item: row }) => (
          <View style={{ gap: theme.space[1] }}>
            <ListRow
              title={row.sponsor_label ?? row.sponsor_name ?? t('sponsorships.unknown')}
              subtitle={
                row.kind === 'cash'
                  ? t('sponsorships.cashRow', { amount: row.amount ?? 0, on: row.received_on })
                  : t('sponsorships.goodsRow', { item: row.item ?? '', on: row.received_on })
              }
              accessibilityLabel={row.sponsor_label ?? row.id}
            />
            {finance?.admin_view ? (
              <Button
                label={t('sponsorships.delete')}
                variant="soft"
                onPress={() => void onDelete(row.id)}
                accessibilityLabel={t('sponsorships.delete')}
              />
            ) : null}
          </View>
        )}
      />
      <BottomActionBar
        actions={[
          { label: t('sponsorships.refresh'), onPress: () => void reload().catch(() => setError(true)), variant: 'secondary' },
          { label: t('sponsorships.export'), onPress: () => void onExport(), variant: 'primary' },
        ]}
      />
    </View>
  );
}
