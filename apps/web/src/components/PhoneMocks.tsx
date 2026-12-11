import type { Messages } from "@/lib/i18n";
import styles from "./landing.module.css";

type Props = { messages: Messages };

/** 목업 히어로 휴대폰 두 장 (일정 홈 · 조편성) — 사진 대신 UI 모형 */
export function PhoneMocks({ messages }: Props) {
  const h = messages.phoneHome;
  const g = messages.phoneGroups;
  return (
    <div aria-label={messages.hero.phonesLabel} role="img" className={styles.phones}>
      <div className={`${styles.phone} ${styles.phoneOffset}`}>
        <div className={styles.phoneInner}>
          <div className={styles.phoneCover}>
            <div className={styles.phoneCoverTitle}>{h.club}</div>
            <div className={styles.phoneCoverMeta}>{h.meta}</div>
          </div>
          <div className={styles.eventCard}>
            <div className={styles.eventLabel}>{h.nextLabel}</div>
            <div className={styles.eventTitle}>{h.nextTitle}</div>
            <div className={styles.eventWhen}>{h.nextWhen}</div>
            <div className={styles.eventCount}>
              {h.rsvpCount} <span className={styles.eventCap}>{h.rsvpCap}</span>
            </div>
            <div className={styles.rsvpRow}>
              <span className={styles.rsvpActive}>{h.going}</span>
              <span className={styles.rsvpIdle}>{h.notGoing}</span>
              <span className={styles.rsvpIdle}>{h.maybe}</span>
            </div>
          </div>
          <div className={styles.rankCard}>
            <div className={styles.rankTitle}>{h.top}</div>
            <div className={`num ${styles.rankRow}`}>
              <span>
                <b className={`${styles.rankBadge} ${styles.rankBadgeGold}`}>1</b>
                {h.p1}
              </span>
              <b>1,642</b>
            </div>
            <div className={`num ${styles.rankRow}`}>
              <span>
                <b className={styles.rankBadge}>2</b>
                {h.p2}
              </span>
              <b>1,618</b>
            </div>
            <div className={`num ${styles.rankRow}`}>
              <span>
                <b className={styles.rankBadge}>3</b>
                {h.p3}
              </span>
              <b>1,597</b>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.phone}>
        <div className={`${styles.phoneInner} ${styles.groupsInner}`}>
          <div className={styles.groupsTitle}>{g.title}</div>
          <div className={styles.groupsMeta}>{g.meta}</div>
          <div className={styles.groupList}>
            <div className={styles.groupCard}>
              <div className={styles.groupHead}>
                <b>{g.g1}</b>
                <span className={`num muted`}>{g.g1Avg}</span>
              </div>
              <div className={styles.groupNames}>{g.g1Names}</div>
            </div>
            <div className={styles.groupCard}>
              <div className={styles.groupHead}>
                <b>{g.g2}</b>
                <span className={`num muted`}>{g.g2Avg}</span>
              </div>
              <div className={styles.groupNames}>{g.g2Names}</div>
            </div>
            <div className={`${styles.groupCard} ${styles.groupCardActive}`}>
              <div className={styles.groupHead}>
                <b>{g.g3}</b>
                <span className={`num muted`}>{g.g3Avg}</span>
              </div>
              <div className={styles.groupNames}>
                {g.g3Names.split(" · ").map((part, idx, arr) => (
                  <span key={part}>
                    {part === "나" || part === "Me" ? <b>{part}</b> : part}
                    {idx < arr.length - 1 ? " · " : ""}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className={styles.groupsNote}>{g.fixed}</div>
          <div className={styles.groupsShare}>{g.share}</div>
        </div>
      </div>
    </div>
  );
}
