import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { useAuth } from '../../../lib/auth/AuthContext';
import { savePendingLink } from '../../account/pendingLink';
import { Banner } from '../../../ui/Banner';
import { Button } from '../../../ui/Button';
import { useTheme } from '../../../ui/theme';

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** 카카오 OIDC 콜백 (FR-A00, SCR-003, 03 §5.1): 코드 교환 → 세션 → 프로필 확인/원래 화면 */
export function KakaoCallbackScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; state?: string; error?: string }>();
  const { session, profile, needsProfileSetup, completeKakaoLogin, consumeReturnTo } = useAuth();
  const started = useRef(false);
  const [signedIn, setSignedIn] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  useEffect(() => {
    // pending state는 한 번만 꺼낼 수 있어서 개발 모드 이중 실행을 막는다
    if (started.current) return;
    started.current = true;
    void completeKakaoLogin({
      code: first(params.code),
      state: first(params.state),
      error: first(params.error),
    }).then(async (result) => {
      if (result.ok && result.linked) {
        router.replace('/me' as Href);
        return;
      }
      if (result.ok) {
        setSignedIn(true);
        return;
      }
      if (result.linkRequired) {
        // 카카오 미인증 이메일이 다른 계정 것 → 그 계정으로 로그인해서 연결 (SCR-012b, FR-A34 ③)
        await savePendingLink({
          provider: 'kakao',
          email: result.linkRequired.email,
          providers: result.linkRequired.providers,
          stage: 'confirm',
        });
        router.replace('/account-link' as Href);
        return;
      }
      setErrorKey(result.messageKey);
    });
  }, [completeKakaoLogin, params.code, params.state, params.error, router]);

  useEffect(() => {
    if (!signedIn || !session || !profile) return;
    // 클럽 유무·마지막 클럽은 ActiveClubBootstrap + index가 본다 (SCR-001)
    router.replace(
      (needsProfileSetup ? '/setup-profile' : consumeReturnTo('/')) as Href,
    );
  }, [signedIn, session, profile, needsProfileSetup, consumeReturnTo, router]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space[4],
        padding: theme.space[4],
        backgroundColor: theme.colors.bg,
      }}
    >
      {errorKey ? (
        <>
          <Banner tone="danger" message={t(errorKey)} />
          <Button
            label={t('auth.kakaoCallback.retry')}
            accessibilityLabel={t('auth.kakaoCallback.retry')}
            onPress={() => router.replace('/login' as Href)}
          />
        </>
      ) : (
        <ActivityIndicator
          color={theme.colors.brand}
          accessibilityLabel={t('auth.kakaoCallback.loading')}
        />
      )}
    </View>
  );
}
