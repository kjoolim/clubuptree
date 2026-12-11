import { useRouter, type Href } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Text, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { listMyClubs } from '../membersApi';
import { selectActiveClub } from '../selectActiveClub';

/** SCR-406 클럽 전환 — 고른 클럽은 KeyValueStore에 기억한다 (T-015a) */
export function ClubSwitchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const { clubs, setClubs, activeClubId } = useClubStore();

  useEffect(() => {
    void listMyClubs().then((rows) => {
      setClubs(
        rows.map((r) => ({
          id: r.id,
          name: r.name,
          sport: r.sport,
          role: r.role,
          level: r.level,
        })),
      );
    });
  }, [setClubs]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4] }}>
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fontFamily.bold,
          fontSize: theme.text.title.fontSize,
          color: theme.colors.ink,
        }}
      >
        {t('club.switch.title')}
      </Text>
      <FlatList
        data={clubs}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ListRow
            title={item.name}
            subtitle={item.role}
            value={item.id === activeClubId ? '✓' : undefined}
            onPress={() => {
              if (!user) return;
              void selectActiveClub(user.id, item.id).then(() => {
                router.replace('/home' as Href);
              });
            }}
            accessibilityLabel={t('club.switch.pick', { name: item.name })}
          />
        )}
      />
    </View>
  );
}
