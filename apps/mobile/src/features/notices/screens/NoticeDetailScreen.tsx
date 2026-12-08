import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';

import { Banner } from '../../../ui/Banner';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { getNoticeDetail, markNoticeRead } from '../api';

type Detail = Awaited<ReturnType<typeof getNoticeDetail>>;

export function NoticeDetailScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    const row = await getNoticeDetail(id);
    setDetail(row);
    if (!row.read_by_me) {
      await markNoticeRead(id);
      setDetail(await getNoticeDetail(id));
    }
  }, [id]);

  useEffect(() => {
    void reload().catch(() => setError(true));
  }, [reload]);

  if (!detail) {
    return (
      <View style={{ flex: 1, padding: theme.space[4], backgroundColor: theme.colors.bg }}>
        {error ? <Banner tone="danger" message={t('notices.detail.error')} /> : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3], backgroundColor: theme.colors.bg }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {detail.title}
      </Text>
      {detail.pinned ? (
        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.brandText }}>{t('notices.detail.pinned')}</Text>
      ) : null}
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>
        {t('notices.detail.readCount', { count: detail.read_count })}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.ink, lineHeight: 22 }}>{detail.body}</Text>
    </ScrollView>
  );
}
