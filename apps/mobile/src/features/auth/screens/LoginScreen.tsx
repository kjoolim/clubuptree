import { Redirect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../lib/auth/AuthContext";
import { clearReturnTo, peekReturnTo } from "../../../lib/auth/redirect";
import type { AuthProviderId } from "../../../lib/auth/types";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { useTheme } from "../../../ui/theme";
import { GoogleLoginButton, KakaoLoginButton } from "../components/SocialLoginButton";
import { parseInviteCode } from "../inviteCode";
import {
  parseLoginIntent,
  resolveSignedInLoginDestination,
  returnPathForLoginIntent,
  type LoginIntent,
  type SignedInLoginDestination,
} from "../loginIntent";

/** Strict Mode 이중 effect에서도 returnTo를 한 번만 소비하기 위한 모듈 캐시 */
const signedInDestCache = new Map<string, SignedInLoginDestination>();

/** SCR-003 로그인 — 목업 Login (T-010c, FR-A00). 온보딩 3장 대신 이 한 화면 */
export function LoginScreen() {
  const { ready, session, needsProfileSetup, rememberReturnTo } = useAuth();
  const params = useLocalSearchParams<{ email?: string; intent?: string }>();
  const intent = parseLoginIntent(params.intent);
  const [signedInDest, setSignedInDest] = useState<SignedInLoginDestination | null>(null);

  // OAuth·이메일 OTP는 /login으로만 돌아오므로, 로그인 전에 intent를 returnTo에 남긴다
  useEffect(() => {
    if (session || !intent) return;
    rememberReturnTo(returnPathForLoginIntent(intent));
  }, [intent, session, rememberReturnTo]);

  // returnTo 소비·intent 유지는 effect에서 (렌더 중 부작용·Strict Mode 이중 consume 방지)
  useEffect(() => {
    if (!ready || !session) {
      signedInDestCache.clear();
      setSignedInDest(null);
      return;
    }
    const cacheKey = `${session.user.id}:${intent ?? ""}:${needsProfileSetup ? 1 : 0}`;
    const cached = signedInDestCache.get(cacheKey);
    if (cached) {
      setSignedInDest(cached);
      return;
    }

    // 프로필 설정 중에는 returnTo를 지우지 않는다. intent만 있으면 덮어쓴다.
    let dest: SignedInLoginDestination;
    if (needsProfileSetup) {
      if (intent) rememberReturnTo(returnPathForLoginIntent(intent));
      dest = { kind: "redirect", href: "/setup-profile" };
    } else {
      const stored = peekReturnTo();
      dest = resolveSignedInLoginDestination({
        intent,
        needsProfileSetup: false,
        storedReturnTo: stored,
      });
      clearReturnTo();
    }
    signedInDestCache.set(cacheKey, dest);
    setSignedInDest(dest);
  }, [ready, session, intent, needsProfileSetup, rememberReturnTo]);

  if (ready && session) {
    if (!signedInDest) {
      return <LoginBootSplash />;
    }
    if (signedInDest.kind === "redirect") {
      return <Redirect href={signedInDest.href as Href} />;
    }
    return <LoginForm initialEmail={params.email} forceInvite intent={intent} />;
  }

  return <LoginForm initialEmail={params.email} intent={intent} />;
}

function LoginBootSplash() {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.colors.bg,
      }}
    >
      <ActivityIndicator color={theme.colors.brand} accessibilityLabel="loading" />
    </View>
  );
}

type LoginFormProps = {
  initialEmail?: string | string[];
  intent: LoginIntent | null;
  /** 로그인된 상태에서 intent=join → 초대 코드 입력만 */
  forceInvite?: boolean;
};

function LoginForm({ initialEmail, intent, forceInvite = false }: LoginFormProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    signInWithOAuth,
    requestEmailOtp,
    verifyEmailOtp,
    authProviders,
  } = useAuth();

  const emailSeed = typeof initialEmail === "string" ? initialEmail : "";
  const [email, setEmail] = useState(emailSeed);
  const show = (p: AuthProviderId) => authProviders.includes(p);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(forceInvite || intent === "join");
  const [invite, setInvite] = useState("");
  const [inviteError, setInviteError] = useState(false);

  useEffect(() => {
    if (forceInvite) setInviteOpen(true);
  }, [forceInvite]);

  async function onOAuth(provider: "kakao" | "google" | "apple") {
    setErrorKey(null);
    setBusy(true);
    try {
      await signInWithOAuth(provider);
    } catch {
      setErrorKey("auth.errors.oauthFailed");
    } finally {
      setBusy(false);
    }
  }

  async function onSendOtp() {
    setErrorKey(null);
    setBusy(true);
    try {
      const result = await requestEmailOtp(email);
      if (!result.ok) {
        setErrorKey(result.messageKey);
        return;
      }
      setOtpSent(true);
    } finally {
      setBusy(false);
    }
  }

  async function onVerifyOtp() {
    setErrorKey(null);
    setBusy(true);
    try {
      const result = await verifyEmailOtp(email, otp);
      if (!result.ok) {
        setErrorKey(result.messageKey);
        return;
      }
      // 세션은 onAuthStateChange로 잡히고, LoginGate Redirect가 진입 화면으로 보낸다
    } finally {
      setBusy(false);
    }
  }

  function openInvite() {
    const code = parseInviteCode(invite);
    if (!code) {
      setInviteError(true);
      return;
    }
    setInviteOpen(false);
    router.push(`/invite/${code}` as Href);
  }

  function closeInvite() {
    setInviteOpen(false);
    if (forceInvite) {
      router.replace("/" as Href);
    }
  }

  const inputStyle = {
    ...theme.text.body,
    minHeight: theme.size.touchMin,
    borderWidth: 1,
    borderColor: theme.colors.lineStrong,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space[4],
    color: theme.colors.ink,
    backgroundColor: theme.colors.surface,
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: theme.space[6],
          paddingTop: insets.top + theme.space[6],
          paddingBottom: insets.bottom + theme.space[6],
        }}
      >
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={t("auth.login.brand")}
          style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}
        >
          <View
            style={{
              width: theme.space[6] + theme.space[1],
              height: theme.space[6] + theme.space[1],
              borderRadius: theme.radius.sm,
              backgroundColor: theme.colors.brand,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <LineIcon
              name="arrowUp"
              color={theme.colors.onBrand}
              size={theme.space[4] + theme.space[1]}
              strokeWidth={2.5}
            />
          </View>
          <Text
            style={{
              ...theme.text.heading,
              fontFamily: theme.text.title.fontFamily,
              color: theme.colors.ink,
            }}
          >
            {t("auth.login.brand")}
          </Text>
        </View>

        <View style={{ marginTop: theme.space[8] + theme.space[8], gap: theme.space[3] }}>
          <View
            style={{
              alignSelf: "flex-start",
              paddingHorizontal: theme.space[3],
              paddingVertical: theme.space[1],
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: theme.colors.brand,
              backgroundColor: theme.colors.brandSoft,
            }}
          >
            <Text
              style={{
                ...theme.text.caption,
                fontFamily: theme.text.label.fontFamily,
                color: theme.colors.brandText,
              }}
            >
              {t("auth.login.tagline")}
            </Text>
          </View>
          <Text
            accessibilityRole="header"
            style={{ ...theme.text.display, color: theme.colors.ink }}
          >
            {t("auth.login.headline1")}
            {"\n"}
            {t("auth.login.headline2")}
            <Text style={{ color: theme.colors.brandText }}>{t("auth.login.headlineAccent")}</Text>
          </Text>
          <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
            {t("auth.login.subtitle")}
          </Text>
        </View>

        {errorKey ? (
          <View style={{ marginTop: theme.space[4] }}>
            <Banner tone="danger" message={t(errorKey)} />
          </View>
        ) : null}

        {!forceInvite ? (
          <View style={{ marginTop: theme.space[8], gap: theme.space[3] }}>
            {show("kakao") ? (
              <KakaoLoginButton
                label={t("auth.login.kakao")}
                onPress={() => void onOAuth("kakao")}
                loading={busy}
              />
            ) : null}
            {show("google") ? (
              <GoogleLoginButton
                label={t("auth.login.google")}
                onPress={() => void onOAuth("google")}
                loading={busy}
              />
            ) : null}
            {show("apple") ? (
              <Button
                label={t("auth.login.apple")}
                onPress={() => void onOAuth("apple")}
                loading={busy}
                variant="secondary"
              />
            ) : null}
          </View>
        ) : null}

        {!forceInvite && show("email") ? (
          <>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: theme.space[3],
                marginTop: theme.space[6],
                marginBottom: theme.space[4],
              }}
            >
              <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
              <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
                {t("auth.login.emailDivider")}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.colors.line }} />
            </View>

            <View style={{ gap: theme.space[3] }}>
              <TextInput
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                placeholder={t("auth.login.emailPlaceholder")}
                placeholderTextColor={theme.colors.lineStrong}
                accessibilityLabel={t("auth.login.emailPlaceholder")}
                style={inputStyle}
              />
              {!otpSent ? (
                <Button
                  label={t("auth.login.sendOtp")}
                  onPress={() => void onSendOtp()}
                  loading={busy}
                  variant="soft"
                />
              ) : (
                <>
                  <TextInput
                    value={otp}
                    onChangeText={setOtp}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    placeholder={t("auth.login.otpPlaceholder")}
                    placeholderTextColor={theme.colors.lineStrong}
                    accessibilityLabel={t("auth.login.otpPlaceholder")}
                    style={inputStyle}
                  />
                  <Button
                    label={t("auth.login.verifyOtp")}
                    onPress={() => void onVerifyOtp()}
                    loading={busy}
                  />
                </>
              )}
            </View>
          </>
        ) : null}

        <View style={{ marginTop: "auto", paddingTop: theme.space[8], gap: theme.space[1] }}>
          {!forceInvite ? (
            <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
              {t("auth.login.terms")}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("auth.login.inviteA11y")}
            onPress={() => {
              setInvite("");
              setInviteError(false);
              setInviteOpen(true);
            }}
            style={{
              minHeight: theme.size.touchMin,
              justifyContent: "center",
              alignSelf: "flex-start",
            }}
          >
            <Text
              style={{
                ...theme.text.caption,
                fontFamily: theme.text.title.fontFamily,
                color: theme.colors.brandText,
              }}
            >
              {t("auth.login.invite")}
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      <BottomSheet
        visible={inviteOpen}
        title={t("auth.login.inviteTitle")}
        closeLabel={t("auth.login.close")}
        onClose={closeInvite}
      >
        <Text style={{ ...theme.text.body, color: theme.colors.inkMuted }}>
          {t("auth.login.inviteHint")}
        </Text>
        {inviteError ? <Banner tone="danger" message={t("auth.login.inviteInvalid")} /> : null}
        <TextInput
          value={invite}
          onChangeText={(v) => {
            setInvite(v);
            setInviteError(false);
          }}
          autoCapitalize="none"
          accessibilityLabel={t("auth.login.inviteLabel")}
          placeholder={t("auth.login.inviteLabel")}
          placeholderTextColor={theme.colors.lineStrong}
          style={inputStyle}
        />
        <Button label={t("auth.login.inviteOpen")} onPress={openInvite} />
      </BottomSheet>
    </View>
  );
}
