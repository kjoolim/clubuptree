import type { Messages } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { clubInitial, formatDateOnly, formatDateTime } from "@/lib/format";
import type { InvitePreview, PreviewError } from "@/lib/preview";
import type { Locale } from "@/lib/site";
import { appInviteUrl, siteConfig } from "@/lib/site";
import { KakaoInAppBanner } from "./KakaoInAppBanner";
import { LogoMark } from "./LogoMark";
import styles from "./invite.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
  result: InvitePreview | PreviewError;
};

function sportMeta(messages: Messages, sport: string): string {
  if (sport === "golf") return messages.landingInvite.sportMetaGolf;
  if (sport === "badminton") return messages.landingInvite.sportMetaBadminton;
  return messages.landingInvite.sportMetaJokgu;
}

function nextTitle(messages: Messages, event: NonNullable<InvitePreview["next_event"]>): string {
  if (event.round_kind === "screen") return `${event.title} · ${messages.landingInvite.roundScreen}`;
  if (event.round_kind === "field") return `${event.title} · ${messages.landingInvite.roundField}`;
  return event.title;
}

/** WEB-02 초대 착지 (목업 Invite) — FR-W02 */
export function InviteLanding({ locale, messages, result }: Props) {
  const i = messages.landingInvite;

  if ("error" in result) {
    const title = result.error === "unavailable" ? i.unavailableTitle : i.invalidTitle;
    const body = result.error === "unavailable" ? i.unavailableBody : i.invalidBody;
    return (
      <div className={styles.page}>
        <div className={styles.brand}>
          <LogoMark size={24} />
          {siteConfig.name}
        </div>
        <div className={styles.stateBlock}>
          <h1 className={styles.stateTitle}>{title}</h1>
          <p className={styles.stateBody}>{body}</p>
          <a className={styles.btnSecondary} href={locale === "en" ? "/en" : "/"}>
            {i.backHome}
          </a>
        </div>
      </div>
    );
  }

  const joinChip = result.join_mode === "approval" ? i.joinApproval : i.joinAuto;
  const when = result.next_event
    ? `${formatDateTime(result.next_event.starts_at, locale)} · ${
        result.next_event.place_name ?? i.placeFallback
      }`
    : null;
  const expires = result.expires_at
    ? t(messages, "landingInvite.expires", { date: formatDateOnly(result.expires_at, locale) })
    : i.expiresOpen;

  return (
    <div className={styles.page}>
      <KakaoInAppBanner message={i.kakaoBanner} actionLabel={i.kakaoExternal} />
      <div className={styles.brand}>
        <LogoMark size={24} />
        {siteConfig.name}
      </div>

      <div className={styles.main}>
        <article className={styles.card}>
          <div className={styles.cardHead}>
            <div className={styles.emblem} aria-hidden="true">
              {clubInitial(result.club.name)}
            </div>
            <div>
              <p className={styles.sportMeta}>{sportMeta(messages, result.club.sport)}</p>
              <h1 className={styles.clubName}>{result.club.name}</h1>
            </div>
          </div>
          <div className={styles.cardBody}>
            <p className={styles.inviteLine}>{i.invited}</p>
            <div className={styles.chips}>
              <span className={styles.chip}>
                {t(messages, "landingInvite.members", { count: result.member_count })}
              </span>
              <span className={styles.chip}>{joinChip}</span>
            </div>
            {result.next_event ? (
              <div className={styles.nextBlock}>
                <p className={styles.nextLabel}>{i.nextEvent}</p>
                <p className={styles.nextTitle}>{nextTitle(messages, result.next_event)}</p>
                <p className={styles.nextWhen}>{when}</p>
              </div>
            ) : null}
          </div>
        </article>
        <p className={styles.benefit}>{i.benefit}</p>
      </div>

      <div className={styles.footerBar}>
        <a
          className={styles.btnKakao}
          href={appInviteUrl(result.code)}
          aria-label={i.startKakao}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 4C7 4 3 7.1 3 11c0 2.5 1.7 4.7 4.2 5.9l-.9 3.3c-.1.3.3.6.6.4l3.9-2.6c.4 0 .8.1 1.2.1 5 0 9-3.1 9-7S17 4 12 4z"
              fill="#191919"
            />
          </svg>
          {i.startKakao}
        </a>
        <a className={styles.btnSecondary} href={appInviteUrl(result.code)} aria-label={i.openApp}>
          {i.openApp}
        </a>
        <p className={styles.expires}>{expires}</p>
      </div>
    </div>
  );
}
