import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { listClubMembers, setMemberRole } from '../membersApi';

export function MembersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId, clubs } = useClubStore();
  const me = clubs.find((c) => c.id === activeClubId);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listClubMembers>>>([]);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!activeClubId) return;
    setRows(await listClubMembers(activeClubId));
  }, [activeClubId]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  async function toggleRole(userId: string, role: 'admin' | 'member') {
    if (!activeClubId || me?.role !== 'owner') return;
    const next = role === 'admin' ? 'member' : 'admin';
    await setMemberRole(activeClubId, userId, next);
    await reload();
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('club.members.title')}
      </Text>
      {error ? <Banner tone="danger" message={t('club.members.error')} /> : null}
      <FlatList
        data={rows}
        keyExtractor={(item) => item.user_id}
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={`${item.role} · Lv.${item.level}`}
            value={me?.role === 'owner' && item.role !== 'owner' ? t('club.members.toggleRole') : undefined}
            onPress={
              me?.role === 'owner' && item.role !== 'owner'
                ? () => void toggleRole(item.user_id, item.role === 'admin' ? 'admin' : 'member')
                : undefined
            }
            accessibilityLabel={`${item.name}, ${item.role}`}
          />
        )}
      />
    </View>
  );
}
