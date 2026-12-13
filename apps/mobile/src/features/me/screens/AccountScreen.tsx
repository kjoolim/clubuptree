import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AccountDeletionError,
  exportAccountData,
  requestAccountDeletion,
  type BlockedClub,
} from '../../account/api';
import { clearActiveClubId } from '../../club/activeClubStorage';
import { useClubStore } from '../../club/clubStore';
import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { BottomSheet } from '../../../ui/BottomSheet';
import { Button } from '../../../ui/Button';
import { ScreenHeader } from '../../../ui/ScreenHeader';
import { useTheme } from '../../../ui/theme';
import { cleanupPushSubscription, logout } from '../logout';

type Sheet = 'delete' | 'solo' | 'export' | null;

/** SCR-506 계정: 로그아웃·삭제·데이터 내보내기 (T-090, NFR-04) */
export function AccountScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut, user } = useAuth();

  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<BlockedClub[]>([]);
  const [soloClubs, setSoloClubs] = useState<BlockedClub[]>([]);
  const [exportUrl, setExportUrl] = useState<string | null>(null);
  const [exportJson, setExportJson] = useState<string | null>(null);

  async function afterDeletionRequested() {
    if (user?.id) await clearActiveClubId(user.id).catch(() => undefined);
    useClubStore.setState({
      activeClubId: null,
      clubs: [],
      hydrated: true,
      entryChoiceDone: false,
    });
    await cleanupPushSubscription();
    await logout({ signOut, queryClient });
    router.replace('/login' as Href);
  }

  async function confirmDelete(deleteSoloClubs: boolean) {
    setBusy(true);
    setError(null);
    try {
      await requestAccountDeletion({ reason: reason.trim() || null, deleteSoloClubs });
      setSheet(null);
      await afterDeletionRequested();
    } catch (e) {
      const err = e as AccountDeletionError;
      if (err?.code === 'OWNER_TRANSFER_REQUIRED') {
        setBlocked(err.blockedClubs ?? []);
        setSoloClubs(err.soloClubs ?? []);
        if ((err.soloClubs?.length ?? 0) > 0 && (err.blockedClubs?.length ?? 0) === 0) {
          setSheet('solo');
        } else {
          setError(t('me.account.deleteOwnerBlocked'));
          setSheet('delete');
        }
      } else {
        setError(t('me.account.deleteError'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function onExport() {
    setBusy(true);
    setError(null);
    setExportUrl(null);
    setExportJson(null);
    try {
      const result = await exportAccountData();
      if (result.url) {
        setExportUrl(result.url);
      } else if (result.data != null) {
        setExportJson(JSON.stringify(result.data, null, 2));
      }
      setSheet('export');
    } catch (e) {
      const code = (e as AccountDeletionError)?.code ?? 'INTERNAL';
      setError(
        code === 'RATE_LIMITED' ? t('me.account.exportRateLimited') : t('me.account.exportError'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <ScreenHeader
        title={t('me.account.screenTitle')}
        leading={{ kind: 'back', label: t('me.account.close'), onPress: () => router.back() }}
      />
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          gap: theme.space[3],
          paddingBottom: insets.bottom + theme.space[6],
        }}
      >
        {error ? <Banner tone="danger" message={error} /> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('me.account.export')}
          onPress={() => void onExport()}
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            paddingHorizontal: theme.space[4],
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{t('me.account.export')}</Text>
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t('me.account.exportHint')}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('me.account.logout')}
          onPress={() => {
            void (async () => {
              setBusy(true);
              try {
                await logout({ signOut, queryClient });
                router.replace('/login' as Href);
              } finally {
                setBusy(false);
              }
            })();
          }}
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            paddingHorizontal: theme.space[4],
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text style={{ ...theme.text.body, color: theme.colors.ink }}>{t('me.account.logout')}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('me.account.delete')}
          onPress={() => {
            setError(null);
            setBlocked([]);
            setSoloClubs([]);
            setSheet('delete');
          }}
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            paddingHorizontal: theme.space[4],
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.surface,
          }}
        >
          <Text style={{ ...theme.text.body, color: theme.colors.danger }}>
            {t('me.account.delete')}
          </Text>
        </Pressable>
      </ScrollView>

      <BottomSheet
        visible={sheet === 'delete'}
        title={t('me.account.deleteTitle')}
        closeLabel={t('me.account.close')}
        onClose={() => setSheet(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('me.account.deleteBody')}
        </Text>
        {blocked.length > 0 ? (
          <View style={{ gap: theme.space[1] }}>
            <Banner tone="warning" message={t('me.account.deleteOwnerBlocked')} />
            {blocked.map((c) => (
              <Text key={c.club_id} style={{ ...theme.text.body, color: theme.colors.ink }}>
                · {c.name}
              </Text>
            ))}
          </View>
        ) : null}
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={t('me.account.deleteReasonLabel')}
          accessibilityLabel={t('me.account.deleteReasonLabel')}
          style={{
            ...theme.text.body,
            minHeight: theme.size.touchMin,
            borderWidth: 1,
            borderColor: theme.colors.lineStrong,
            borderRadius: theme.radius.sm,
            paddingHorizontal: theme.space[3],
            color: theme.colors.ink,
            backgroundColor: theme.colors.surface,
          }}
        />
        <Button
          label={t('me.account.deleteConfirm')}
          loading={busy}
          onPress={() => void confirmDelete(false)}
        />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'solo'}
        title={t('me.account.deleteSoloTitle')}
        closeLabel={t('me.account.close')}
        onClose={() => setSheet(null)}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t('me.account.deleteSoloBody')}
        </Text>
        {soloClubs.map((c) => (
          <Text key={c.club_id} style={{ ...theme.text.body, color: theme.colors.ink }}>
            · {c.name}
          </Text>
        ))}
        <Button
          label={t('me.account.deleteSoloConfirm')}
          loading={busy}
          onPress={() => void confirmDelete(true)}
        />
      </BottomSheet>

      <BottomSheet
        visible={sheet === 'export'}
        title={t('me.account.exportDone')}
        closeLabel={t('me.account.close')}
        onClose={() => setSheet(null)}
      >
        {exportUrl ? (
          <Button
            label={t('me.account.exportOpen')}
            onPress={() => {
              void Linking.openURL(exportUrl);
            }}
          />
        ) : null}
        {exportJson ? (
          <Text
            selectable
            style={{ ...theme.text.caption, color: theme.colors.inkMuted, maxHeight: 240 }}
          >
            {exportJson}
          </Text>
        ) : null}
      </BottomSheet>
    </View>
  );
}
