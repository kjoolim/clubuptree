import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { goBackOrReplace } from '../../../lib/navigation';
import { Banner } from '../../../ui/Banner';
import { BottomActionBar } from '../../../ui/BottomActionBar';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { Toggle } from '../../../ui/Toggle';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../../club/clubStore';
import { upsertNotice } from '../api';

export function NoticeEditorScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { activeClubId } = useClubStore();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSave() {
    if (!activeClubId || !title.trim()) return;
    setBusy(true);
    setError(false);
    try {
      const id = await upsertNotice({
        club_id: activeClubId,
        title: title.trim(),
        body: body.trim(),
        pinned,
      });
      router.replace(`/notice/${id}` as Href);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScreenHeader
        title={t('notices.editor.title')}
        leading={{
          kind: 'back',
          label: t('me.back'),
          onPress: () => goBackOrReplace('/notices' as Href),
        }}
      />
      <View style={{ flex: 1, padding: theme.space[4], gap: theme.space[3] }}>
      {error ? <Banner tone="danger" message={t('notices.editor.error')} /> : null}
      <TextInput
        accessibilityLabel={t('notices.editor.name')}
        value={title}
        onChangeText={setTitle}
        placeholder={t('notices.editor.name')}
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
        accessibilityLabel={t('notices.editor.body')}
        value={body}
        onChangeText={setBody}
        placeholder={t('notices.editor.body')}
        placeholderTextColor={theme.colors.inkMuted}
        multiline
        style={{
          fontFamily: fontFamily.regular,
          color: theme.colors.ink,
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.md,
          padding: theme.space[3],
          minHeight: 140,
          textAlignVertical: 'top',
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('notices.editor.pin')}</Text>
        <Toggle value={pinned} onValueChange={setPinned} accessibilityLabel={t('notices.editor.pin')} />
      </View>
      <BottomActionBar
        hint={busy ? '…' : undefined}
        actions={[{ label: t('notices.editor.save'), onPress: () => void onSave(), variant: 'primary' }]}
      />
      </View>
    </View>
  );
}
