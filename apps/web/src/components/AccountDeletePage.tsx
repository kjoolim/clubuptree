"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";

import {
  AccountDeletionError,
  cancelAccountDeletion,
  fetchAccountDeletionStatus,
  requestAccountDeletion,
  type AccountDeletionStatus,
  type BlockedClub,
} from "@/lib/accountDeletion";
import { getBrowserAuthClient, isAuthConfigured } from "@/lib/authClient";
import { getAuthProviders, type AuthProviderId } from "@/lib/authProviders";
import type { Messages } from "@/lib/i18n";
import { startKakaoLogin } from "@/lib/kakaoAuth";
import { localePath, type Locale } from "@/lib/site";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import styles from "./account-delete.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
};

type Phase = "loading" | "login" | "delete" | "solo" | "pending" | "done" | "cancelled" | "unavailable";

/** WEB-08 계정 삭제 요청 (FR-W08, NFR-04) — T-090과 같은 RPC */
export function AccountDeletePage({ locale, messages }: Props) {
  const copy = messages.accountDelete;
  const providers = useMemo(() => getAuthProviders(), []);
  const returnTo = localePath(locale, "/account/delete");
  const holdResultRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AccountDeletionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [blocked, setBlocked] = useState<BlockedClub[]>([]);
  const [soloClubs, setSoloClubs] = useState<BlockedClub[]>([]);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    if (holdResultRef.current) return;
    if (!isAuthConfigured()) {
      setPhase("unavailable");
      return;
    }
    try {
      const client = getBrowserAuthClient();
      const { data } = await client.auth.getSession();
      const sessionUser = data.session?.user ?? null;
      setUser(sessionUser);
      if (!sessionUser) {
        setStatus(null);
        setPhase("login");
        return;
      }
      const deletion = await fetchAccountDeletionStatus(client);
      setStatus(deletion);
      if (deletion.status === "pending") {
        setScheduledAt(deletion.scheduled_at);
        setPhase("pending");
      } else {
        setPhase("delete");
      }
    } catch {
      setError(copy.loadError);
      setPhase("login");
    }
  }, [copy.loadError]);

  useEffect(() => {
    void refreshSession();
    if (!isAuthConfigured()) return;
    const client = getBrowserAuthClient();
    const { data: sub } = client.auth.onAuthStateChange(() => {
      void refreshSession();
    });
    return () => sub.subscription.unsubscribe();
  }, [refreshSession]);

  async function signOut() {
    const client = getBrowserAuthClient();
    await client.auth.signOut();
    setUser(null);
    setPhase("login");
  }

  async function onOAuth(provider: Exclude<AuthProviderId, "kakao" | "email">) {
    setBusy(true);
    setError(null);
    try {
      const client = getBrowserAuthClient();
      const { error: oauthError } = await client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}${returnTo}`,
        },
      });
      if (oauthError) setError(copy.loginError);
    } catch {
      setError(copy.loginError);
    } finally {
      setBusy(false);
    }
  }

  async function onKakao() {
    setBusy(true);
    setError(null);
    try {
      await startKakaoLogin(returnTo);
    } catch {
      setError(copy.loginError);
      setBusy(false);
    }
  }

  async function sendOtp() {
    setBusy(true);
    setError(null);
    try {
      const client = getBrowserAuthClient();
      const { error: otpError } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        setError(copy.loginError);
        return;
      }
      setOtpSent(true);
    } catch {
      setError(copy.loginError);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setBusy(true);
    setError(null);
    try {
      const client = getBrowserAuthClient();
      const { error: verifyError } = await client.auth.verifyOtp({
        email: email.trim(),
        token: otp.trim(),
        type: "email",
      });
      if (verifyError) {
        setError(copy.loginError);
        return;
      }
      await refreshSession();
    } catch {
      setError(copy.loginError);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(deleteSoloClubs: boolean) {
    setBusy(true);
    setError(null);
    try {
      const client = getBrowserAuthClient();
      const result = await requestAccountDeletion(client, {
        reason: reason.trim() || null,
        deleteSoloClubs,
      });
      holdResultRef.current = true;
      setScheduledAt(result.scheduled_at);
      setPhase("done");
      setUser(null);
      await client.auth.signOut();
    } catch (e) {
      const err = e as AccountDeletionError;
      if (err?.code === "OWNER_TRANSFER_REQUIRED") {
        setBlocked(err.blockedClubs ?? []);
        setSoloClubs(err.soloClubs ?? []);
        if ((err.soloClubs?.length ?? 0) > 0 && (err.blockedClubs?.length ?? 0) === 0) {
          setPhase("solo");
        } else {
          setError(copy.deleteOwnerBlocked);
          setPhase("delete");
        }
      } else {
        setError(copy.deleteError);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onCancelDeletion() {
    setBusy(true);
    setError(null);
    try {
      const client = getBrowserAuthClient();
      await cancelAccountDeletion(client);
      holdResultRef.current = true;
      setPhase("cancelled");
    } catch {
      setError(copy.cancelError);
    } finally {
      setBusy(false);
    }
  }

  function providerLabel(id: AuthProviderId): string {
    if (id === "kakao") return copy.providerKakao;
    if (id === "google") return copy.providerGoogle;
    if (id === "apple") return copy.providerApple;
    return copy.providerEmail;
  }

  return (
    <div className="site-shell">
      <SiteHeader locale={locale} messages={messages} />
      <main className={`site-main ${styles.page}`}>
        <h1 className={styles.title}>{copy.h1}</h1>
        <p className={styles.lead}>{copy.lead}</p>

        {error ? <p className={`${styles.banner} ${styles.bannerDanger}`} role="alert">{error}</p> : null}

        {phase === "loading" ? <p className={styles.muted}>{copy.loading}</p> : null}

        {phase === "unavailable" ? (
          <div className={styles.panel}>
            <p className={styles.muted}>{copy.unavailable}</p>
          </div>
        ) : null}

        {phase === "login" ? (
          <div className={styles.panel}>
            <p className={styles.muted}>{copy.loginLead}</p>
            <div className={styles.providerList}>
              {providers.includes("kakao") ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnKakao}`}
                  disabled={busy}
                  aria-label={providerLabel("kakao")}
                  onClick={() => void onKakao()}
                >
                  {providerLabel("kakao")}
                </button>
              ) : null}
              {providers.includes("google") ? (
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy}
                  aria-label={providerLabel("google")}
                  onClick={() => void onOAuth("google")}
                >
                  {providerLabel("google")}
                </button>
              ) : null}
              {providers.includes("apple") ? (
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy}
                  aria-label={providerLabel("apple")}
                  onClick={() => void onOAuth("apple")}
                >
                  {providerLabel("apple")}
                </button>
              ) : null}
            </div>
            {providers.includes("email") ? (
              <div className={styles.field}>
                <label htmlFor="account-delete-email">{copy.emailLabel}</label>
                <input
                  id="account-delete-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-label={copy.emailLabel}
                />
                {!otpSent ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnPrimary}`}
                    disabled={busy || !email.trim()}
                    aria-label={copy.emailSend}
                    onClick={() => void sendOtp()}
                  >
                    {copy.emailSend}
                  </button>
                ) : (
                  <>
                    <label htmlFor="account-delete-otp">{copy.otpLabel}</label>
                    <input
                      id="account-delete-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      aria-label={copy.otpLabel}
                    />
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnPrimary}`}
                      disabled={busy || !otp.trim()}
                      aria-label={copy.otpVerify}
                      onClick={() => void verifyOtp()}
                    >
                      {copy.otpVerify}
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        ) : null}

        {phase === "delete" || phase === "solo" ? (
          <div className={styles.panel}>
            {user?.email ? (
              <p className={styles.muted}>
                {copy.signedInAs}: {user.email}
              </p>
            ) : null}

            {phase === "delete" ? (
              <>
                <p className={styles.muted}>{copy.deleteBody}</p>
                {blocked.length > 0 ? (
                  <>
                    <p className={`${styles.banner} ${styles.bannerWarn}`}>{copy.deleteOwnerBlocked}</p>
                    <ul className={styles.clubList}>
                      {blocked.map((c) => (
                        <li key={c.club_id}>{c.name}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <div className={styles.field}>
                  <label htmlFor="account-delete-reason">{copy.deleteReasonLabel}</label>
                  <textarea
                    id="account-delete-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    aria-label={copy.deleteReasonLabel}
                  />
                </div>
                <div className={styles.row}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    disabled={busy}
                    aria-label={copy.deleteConfirm}
                    onClick={() => {
                      setBlocked([]);
                      setSoloClubs([]);
                      void confirmDelete(false);
                    }}
                  >
                    {copy.deleteConfirm}
                  </button>
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={busy}
                    aria-label={copy.logout}
                    onClick={() => void signOut()}
                  >
                    {copy.logout}
                  </button>
                </div>
              </>
            ) : null}

            {phase === "solo" ? (
              <>
                <p className={styles.strong}>{copy.deleteSoloTitle}</p>
                <p className={styles.muted}>{copy.deleteSoloBody}</p>
                <ul className={styles.clubList}>
                  {soloClubs.map((c) => (
                    <li key={c.club_id}>{c.name}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  disabled={busy}
                  aria-label={copy.deleteSoloConfirm}
                  onClick={() => void confirmDelete(true)}
                >
                  {copy.deleteSoloConfirm}
                </button>
              </>
            ) : null}
          </div>
        ) : null}

        {phase === "pending" ? (
          <div className={styles.panel}>
            <p className={`${styles.banner} ${styles.bannerInfo}`}>{copy.deletePendingBanner}</p>
            <p className={styles.muted}>{copy.cancelBody}</p>
            <p className={styles.muted}>{copy.cancelInviteNote}</p>
            {scheduledAt || status?.scheduled_at ? (
              <p className={styles.strong}>
                {copy.cancelScheduled}: {scheduledAt ?? status?.scheduled_at}
              </p>
            ) : null}
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={busy}
              aria-label={copy.cancelConfirm}
              onClick={() => void onCancelDeletion()}
            >
              {copy.cancelConfirm}
            </button>
          </div>
        ) : null}

        {phase === "done" ? (
          <div className={styles.panel}>
            <p className={`${styles.banner} ${styles.bannerInfo}`}>{copy.doneTitle}</p>
            <p className={styles.muted}>{copy.doneBody}</p>
            {scheduledAt ? (
              <p className={styles.strong}>
                {copy.cancelScheduled}: {scheduledAt}
              </p>
            ) : null}
          </div>
        ) : null}

        {phase === "cancelled" ? (
          <div className={styles.panel}>
            <p className={`${styles.banner} ${styles.bannerInfo}`}>{copy.cancelDone}</p>
          </div>
        ) : null}

        <Link href={localePath(locale, "/")} className={styles.back}>
          {copy.backHome}
        </Link>
      </main>
      <SiteFooter locale={locale} messages={messages} />
    </div>
  );
}
