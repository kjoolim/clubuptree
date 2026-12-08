import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, View } from 'react-native';

import { Button } from '../../../ui/Button';
import { ListRow } from '../../../ui/ListRow';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { listPinnedNotices } from '../../notices/api';

type Pinned = Awaited<ReturnType<typeof listPinnedNotices>>[number];

/** SCR-101 클럽 홈 — pinned_notice 블록 (T-023). 전체 블록 편집은 T-066 */
export function HomeScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [pinned, setPinned] = useState<Pinned[]>([]);

  useEffect(() => {
    if (!activeClubId) {
      setPinned([]);
      return;
    }
    void listPinnedNotices(activeClubId)
      .then(setPinned)
      .catch(() => setPinned([]));
  }, [activeClubId]);

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        padding: theme.space[4],
        gap: theme.space[3],
      }}
    >
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('homeBlock.pinned_notice')}
      </Text>
      {pinned.length === 0 ? (
        <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('notices.pinned.empty')}</Text>
      ) : (
        pinned.map((item) => (
          <ListRow
            key={item.id}
            title={item.title}
            subtitle={t('notices.list.readCount', { count: item.read_count })}
            onPress={() => router.push(`/notice/${item.id}` as Href)}
            accessibilityLabel={item.title}
          />
        ))
      )}
      <Button
        label={t('notices.list.title')}
        onPress={() => router.push('/notices' as Href)}
        variant="secondary"
        accessibilityLabel={t('notices.list.title')}
      />
    </View>
  );
}
