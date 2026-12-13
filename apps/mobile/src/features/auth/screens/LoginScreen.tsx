import { Redirect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAuth } from "../../../lib/auth/AuthContext";
import type { AuthProviderId } from "../../../lib/auth/types";
import { Banner } from "../../../ui/Banner";
import { BottomSheet } from "../../../ui/BottomSheet";
import { Button } from "../../../ui/Button";
import { LineIcon } from "../../../ui/LineIcon";
import { useTheme } from "../../../ui/theme";
import { GoogleLoginButton, KakaoLoginButton } from "../components/SocialLoginButton";
import { parseInviteCode } from "../inviteCode";

/** SCR-003 로그인 — 목업 Login (T-010c, FR-A00). 온보딩 3장 대신 이 한 화면 */
export function LoginScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    ready,
    session,
    needsProfileSetup,
    signInWithOAuth,
    requestEmailOtp,
    verifyEmailOtp,
    consumeReturnTo,
    authProviders,
  } = useAuth();

  // Google OAuth·이메일 OTP 후 /login에 세션이 잡히면 진입 분기(index)로
  if (ready && session) {
    return (
      <Redirect
        href={(needsProfileSetup ? "/setup-profile" : consumeReturnTo("/")) as Href}
      />
    );
  }
  // '이미 가입된 이메일'(SCR-012b)에서 이메일 인증번호로 로그인하러 오면 이메일을 채워 둔다
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const show = (p: AuthProviderId) => authProviders.includes(p);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState("");
  const [inviteError, setInviteError] = useState(false);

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
      // 세션은 onAuthStateChange로 잡히고, 위 Redirect가 진입 화면으로 보낸다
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

        {show("email") ? (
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
          <Text style={{ ...theme.text.caption, color: theme.colors.inkMuted }}>
            {t("auth.login.terms")}
          </Text>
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
        onClose={() => setInviteOpen(false)}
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
