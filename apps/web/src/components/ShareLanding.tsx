import type { Messages } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { clubInitial, formatDateTime } from "@/lib/format";
import type { Locale } from "@/lib/site";
import { siteConfig } from "@/lib/site";
import { KakaoInAppBanner } from "./KakaoInAppBanner";
import { LogoMark } from "./LogoMark";
import styles from "./invite.module.css";

type State = "ok" | "denied" | "not_found" | "unavailable";

type Props = {
  locale: Locale;
  messages: Messages;
  state: State;
  kindLabel: string;
  clubName?: string;
  clubSport?: string;
  memberCount?: number;
  title?: string;
  subtitle?: string;
  lines?: string[];
  openHref: string;
  hint?: string;
};

function sportMeta(messages: Messages, sport?: string): string {
  if (sport === "golf") return messages.landingInvite.sportMetaGolf;
  if (sport === "jokgu") return messages.landingInvite.sportMetaJokgu;
  if (sport === "badminton") return messages.landingInvite.sportMetaBadminton;
  return kindLabelFallback(messages);
}

function kindLabelFallback(messages: Messages): string {
  return messages.shareLanding.eventLabel;
}

/** WEB-03 일정·경기·회칙 공유 착지 — FR-W03 */
export function ShareLanding({
  locale,
  messages,
  state,
  kindLabel,
  clubName,
  clubSport,
  memberCount,
  title,
  subtitle,
  lines,
  openHref,
  hint,
}: Props) {
  const s = messages.shareLanding;
  void locale;

  if (state !== "ok") {
    const map = {
      denied: { title: s.deniedTitle, body: s.deniedBody },
      not_found: { title: s.notFoundTitle, body: s.notFoundBody },
      unavailable: { title: s.unavailableTitle, body: s.unavailableBody },
    } as const;
    const copy = map[state === "denied" ? "denied" : state === "unavailable" ? "unavailable" : "not_found"];
    return (
      <div className={styles.page}>
        <div className={styles.brand}>
          <LogoMark size={24} />
          {siteConfig.name}
        </div>
        <div className={styles.stateBlock}>
          <h1 className={styles.stateTitle}>{copy.title}</h1>
          <p className={styles.stateBody}>{copy.body}</p>
          {clubName ? <p className={styles.stateBody}>{clubName}</p> : null}
          {state === "denied" ? (
            <a className={styles.btnSecondary} href={openHref}>
              {s.openApp}
            </a>
          ) : (
            <a className={styles.btnSecondary} href={locale === "en" ? "/en" : "/"}>
              {s.backHome}
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <KakaoInAppBanner
        message={messages.landingInvite.kakaoBanner}
        actionLabel={messages.landingInvite.kakaoExternal}
      />
      <div className={styles.brand}>
        <LogoMark size={24} />
        {siteConfig.name}
      </div>
      <div className={styles.main}>
        <article className={styles.card}>
          <div className={styles.cardHead}>
            <div className={styles.emblem} aria-hidden="true">
              {clubInitial(clubName ?? siteConfig.name)}
            </div>
            <div>
              <p className={styles.sportMeta}>{sportMeta(messages, clubSport)}</p>
              <h1 className={styles.clubName}>{clubName}</h1>
            </div>
          </div>
          <div className={styles.cardBody}>
            <p className={styles.inviteLine}>{title}</p>
            <div className={styles.chips}>
              <span className={styles.chip}>{kindLabel}</span>
              {typeof memberCount === "number" ? (
                <span className={styles.chip}>
                  {t(messages, "shareLanding.members", { count: memberCount })}
                </span>
              ) : null}
            </div>
            {(subtitle || (lines && lines.length > 0)) && (
              <div className={styles.nextBlock}>
                {subtitle ? <p className={styles.nextTitle}>{subtitle}</p> : null}
                {(lines ?? []).map((line) => (
                  <p key={line} className={styles.nextWhen}>
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>
        </article>
        {hint ? <p className={styles.benefit}>{hint}</p> : null}
      </div>
      <div className={styles.footerBar}>
        <a className={styles.btnKakao} href={openHref} aria-label={s.openApp}>
          {s.openApp}
        </a>
      </div>
    </div>
  );
}

export function formatShareWhen(iso: string, locale: Locale, place: string | null, fallback: string) {
  return `${formatDateTime(iso, locale)} · ${place ?? fallback}`;
}
