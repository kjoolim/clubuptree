import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../../lib/auth/AuthContext';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { LineIcon } from '../../../ui/LineIcon';
import { useTheme } from '../../../ui/theme';
import { GoogleLoginButton, KakaoLoginButton } from '../../auth/components/SocialLoginButton';
import { AccountCleanupError, cleanupNewAccount, fetchAccountStatus } from '../api';
import { clearPendingLink, loadPendingLink, savePendingLink } from '../pendingLink';

type Existing = 'kakao' | 'google' | 'email';
const EXISTING_ORDER: readonly Existing[] = ['kakao', 'google', 'email'];

type Model = {
  /** 이 계정 세션이 있음 = 자동 연결 안 된 새 계정(빈 계정 삭제 후 진행) */
  fromSession: boolean;
  next: 'kakao' | 'google';
  existing: Existing;
  existingAll: string[];
  email: string | null;
};

/** 강조할 값(이메일·수단 이름)만 굵게 */
function emphasize(text: string, values: (string | null)[]): { text: string; strong: boolean }[] {
  const marks = values.filter((v): v is string => Boolean(v));
  if (marks.length === 0) return [{ text, strong: false }];
  const pattern = new RegExp(`(${marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
  return text
    .split(pattern)
    .filter(Boolean)
    .map((part) => ({ text: part, strong: marks.includes(part) }));
}

/**
 * SCR-012b 이미 가입된 이메일 — 목업 AccountLink (T-010d, FR-A34 ③).
 * 같은 이메일의 원래 계정으로 한 번 로그인해야 새 수단이 연결된다. 두 계정을 서버가 몰래 합치지 않는다.
 */
export function AccountLinkScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { ready, session, user, signInWithOAuth, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  const pendingQuery = useQuery({ queryKey: ['account', 'pendingLink'], queryFn: () => loadPendingLink() });
  const statusQuery = useQuery({
    queryKey: ['account', 'status', user?.id],
    queryFn: fetchAccountStatus,
    enabled: Boolean(user?.id) && pendingQuery.isSuccess && !pendingQuery.data,
  });

  const pending = pendingQuery.data ?? null;
  let model: Model | null = null;
  if (pending) {
    const existing = EXISTING_ORDER.find((p) => pending.providers.includes(p)) ?? 'email';
    model = {
      fromSession: false,
      next: pending.provider,
      existing,
      existingAll: pending.providers,
      email: pending.email,
    };
  } else if (statusQuery.data?.conflict) {
    const conflict = statusQuery.data.conflict;
    const identityEmail = user?.identities
      ?.map((i) => i.identity_data?.email)
      .find((e): e is string => typeof e === 'string' && e.length > 0);
    const next = statusQuery.data.providers.find((p): p is 'kakao' | 'google' =>
      p === 'kakao' || p === 'google',
    );
    if (next) {
      model = {
        fromSession: true,
        next,
        existing: EXISTING_ORDER.find((p) => conflict.providers.includes(p)) ?? 'email',
        existingAll: conflict.providers,
        email: identityEmail?.toLowerCase() ?? statusQuery.data.email,
      };
    }
  }

  const loading =
    !ready || pendingQuery.isLoading || (Boolean(user?.id) && !pending && statusQuery.isLoading);
  if (!loading && !model) {
    return <Redirect href={(session ? '/' : '/login') as Href} />;
  }

  const providerName = (p: string) => t(`accountLink.provider.${p}`, { defaultValue: p });
  const existingNames = model
    ? model.existingAll
        .filter((p) => p !== 'email' || model.existingAll.length === 1)
        .map(providerName)
        .join(', ')
    : '';
  const nextName = model ? providerName(model.next) : '';
  const body = model
    ? t('accountLink.body', {
        email: model.email ?? t('accountLink.thisEmail'),
        existing: existingNames,
        next: nextName,
      })
    : '';

  async function continueWithExisting() {
    if (!model) return;
    setBusy(true);
    setErrorKey(null);
    try {
      if (model.fromSession) {
        // 연결할 수단이 이 빈 새 계정에 붙어 있으므로 먼저 지워야 원래 계정에 연결할 수 있다
        await cleanupNewAccount();
        await signOut();
        queryClient.clear();
      }
      await savePendingLink({
        provider: model.next,
        email: model.email,
        providers: model.existingAll,
        stage: 'link',
      });
      if (model.existing === 'email') {
        router.replace({ pathname: '/login', params: model.email ? { email: model.email } : {} } as Href);
      } else {
        await signInWithOAuth(model.existing);
      }
    } catch (e) {
      setErrorKey(
        e instanceof AccountCleanupError && e.code === 'ACCOUNT_NOT_EMPTY'
          ? 'accountLink.errors.notEmpty'
          : 'accountLink.errors.failed',
      );
    } finally {
      setBusy(false);
    }
  }

  async function startOver() {
    setBusy(true);
    try {
      await clearPendingLink();
      if (session) {
        await signOut();
        queryClient.clear();
      }
      router.replace('/login' as Href);
    } finally {
      setBusy(false);
    }
  }

  const ctaLabel = model ? t(`accountLink.continue.${model.existing}`) : '';

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.bg,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: theme.space[6],
          paddingTop: theme.space[8],
          gap: theme.space[4],
        }}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: theme.size.buttonLg + theme.space[2],
            height: theme.size.buttonLg + theme.space[2],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <LineIcon name="link" color={theme.colors.brandText} size={theme.space[6]} strokeWidth={2.5} />
        </View>
        <Text accessibilityRole="header" style={{ ...theme.text.title, color: theme.colors.ink }}>
          {t('accountLink.title')}
        </Text>
        {model ? (
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {emphasize(body, [model.email, existingNames]).map((part, i) => (
              <Text
                key={i}
                style={
                  part.strong
                    ? { fontFamily: theme.text.title.fontFamily, color: theme.colors.ink }
                    : undefined
                }
              >
                {part.text}
              </Text>
            ))}
          </Text>
        ) : null}

        <View
          style={{
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.colors.line,
            padding: theme.space[4],
            gap: theme.space[1],
          }}
        >
          <Text style={{ ...theme.text.label, fontFamily: theme.text.title.fontFamily, color: theme.colors.ink }}>
            {t('accountLink.whatHappens')}
          </Text>
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('accountLink.keepData')}
          </Text>
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t('accountLink.bothWork', { existing: existingNames, next: nextName })}
          </Text>
        </View>

        {errorKey ? <Banner tone="danger" message={t(errorKey)} /> : null}
      </ScrollView>

      <View style={{ paddingHorizontal: theme.space[4], paddingVertical: theme.space[4], gap: theme.space[3] }}>
        {model?.existing === 'kakao' ? (
          <KakaoLoginButton label={ctaLabel} loading={busy || loading} onPress={() => void continueWithExisting()} />
        ) : model?.existing === 'google' ? (
          <GoogleLoginButton label={ctaLabel} loading={busy || loading} onPress={() => void continueWithExisting()} />
        ) : (
          <Button
            label={ctaLabel || t('accountLink.title')}
            size="lg"
            loading={busy || loading}
            onPress={() => void continueWithExisting()}
          />
        )}
        <Button
          label={t('accountLink.startOver')}
          variant="secondary"
          size="lg"
          disabled={busy}
          onPress={() => void startOver()}
        />
      </View>
    </View>
  );
}
