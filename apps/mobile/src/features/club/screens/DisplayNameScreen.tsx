import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text, TextInput, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';
import { fontFamily } from '../../../ui/tokens';
import { useClubStore } from '../clubStore';
import { setDisplayName } from '../useMemberName';

export function DisplayNameScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { user, profile } = useAuth();
  const { activeClubId } = useClubStore();
  const [name, setName] = useState(profile?.nickname ?? '');
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!activeClubId || !user) return;
    setBusy(true);
    setError(false);
    setSaved(false);
    try {
      await setDisplayName(activeClubId, user.id, name);
      setSaved(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, padding: theme.space[4], gap: theme.space[3] }}>
      <Text accessibilityRole="header" style={{ fontFamily: fontFamily.bold, fontSize: theme.text.title.fontSize, color: theme.colors.ink }}>
        {t('club.displayName.title')}
      </Text>
      <Text style={{ fontFamily: fontFamily.regular, color: theme.colors.inkMuted }}>{t('club.displayName.hint')}</Text>
      {error ? <Banner tone="danger" message={t('club.displayName.error')} /> : null}
      {saved ? <Banner tone="info" message={t('club.displayName.saved')} /> : null}
      <Text style={{ fontFamily: fontFamily.semibold, color: theme.colors.ink }}>{t('club.displayName.label')}</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={20}
        accessibilityLabel={t('club.displayName.label')}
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
      <Button
        label={t('club.displayName.save')}
        onPress={() => void save()}
        loading={busy}
        disabled={!activeClubId || !user}
        accessibilityLabel={t('club.displayName.save')}
      />
    </View>
  );
}
