import type { Messages } from "@/lib/i18n";
import { appLoginUrl, type Locale } from "@/lib/site";
import { InviteCodeForm } from "./InviteCodeForm";
import { PhoneMocks } from "./PhoneMocks";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";
import styles from "./landing.module.css";

type Props = {
  locale: Locale;
  messages: Messages;
};

/** WEB-01 랜딩 — 목업 Landing / Landing-mobile (FR-W01, 감사 §4.4) */
export function LandingPage({ locale, messages }: Props) {
  const h = messages.hero;
  const c = messages.compare;
  const f = messages.features;
  const how = messages.how;
  const faq = messages.faq;
  const cta = messages.cta;

  return (
    <div className="site-shell">
      <a className="skip-link" href="#top">
        Skip
      </a>
      <SiteHeader locale={locale} messages={messages} />
      <main id="top" className="site-main">
        <section className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.badge}>{h.badge}</p>
            <h1 className={styles.heroTitle}>
              {h.titleBefore}
              <br />
              {h.titleMid}
              <br />
              <span className={styles.accent}>{h.titleAccent}</span>
            </h1>
            <p className={styles.lead}>{h.lead}</p>
            <div className={styles.ctaRow}>
              <a href={appLoginUrl("create-club")} className="btn btn-primary">
                {h.start}
              </a>
              <a href="#invite" className="btn btn-secondary">
                {h.invite}
              </a>
            </div>
            <p className={styles.hint}>
              <CheckIcon />
              {h.hint}
            </p>
          </div>
          <PhoneMocks messages={messages} />
        </section>

        <section aria-label={c.label} className={styles.compare}>
          <div className={styles.compareGrid}>
            {[
              [c.old1, c.new1],
              [c.old2, c.new2],
              [c.old3, c.new3],
            ].map(([oldText, newText]) => (
              <div key={newText} className={styles.compareItem}>
                <p className={styles.compareFrom}>{c.from}</p>
                <p className={styles.compareOld}>{oldText}</p>
                <p className={styles.compareNew}>{newText}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className={styles.features}>
          <div className={styles.featuresIntro}>
            <h2 className="section-title">{f.title}</h2>
            <p className={styles.featuresLead}>{f.lead}</p>
          </div>
          <div className={styles.featureGrid}>
            <article className={styles.featureCard}>
              <div className={styles.featureIcon}>
                <GolfIcon />
              </div>
              <h3>{f.golfTitle}</h3>
              <ul>
                <li>· {f.golf1}</li>
                <li>· {f.golf2}</li>
                <li>· {f.golf3}</li>
                <li>· {f.golf4}</li>
              </ul>
            </article>
            <article className={styles.featureCard}>
              <div className={styles.featureIcon}>
                <BallIcon />
              </div>
              <h3>{f.jokguTitle}</h3>
              <ul>
                <li>· {f.jokgu1}</li>
                <li>· {f.jokgu2}</li>
                <li>· {f.jokgu3}</li>
                <li>· {f.jokgu4}</li>
              </ul>
            </article>
            <article className={styles.featureCard}>
              <div className={styles.featureIcon}>
                <BadmintonIcon />
              </div>
              <h3>{f.badmintonTitle}</h3>
              <ul>
                <li>· {f.badminton1}</li>
                <li>· {f.badminton2}</li>
                <li>· {f.badminton3}</li>
                <li>· {f.badminton4}</li>
              </ul>
            </article>
            <article className={styles.featureCard}>
              <div className={styles.featureIcon}>
                <OpsIcon />
              </div>
              <h3>{f.opsTitle}</h3>
              <ul>
                <li>· {f.ops1}</li>
                <li>· {f.ops2}</li>
                <li>· {f.ops3}</li>
                <li>· {f.ops4}</li>
              </ul>
            </article>
          </div>
        </section>

        <section id="how" className={styles.how}>
          <div className={styles.howInner}>
            <h2 className="section-title">{how.title}</h2>
            <ol className={styles.howList}>
              <li className={styles.howItem}>
                <span className={`num ${styles.howNum}`}>1</span>
                <b>{how.step1Title}</b>
                <span>{how.step1Body}</span>
              </li>
              <li className={styles.howItem}>
                <span className={`num ${styles.howNum}`}>2</span>
                <b>{how.step2Title}</b>
                <span>{how.step2Body}</span>
              </li>
              <li className={styles.howItem}>
                <span className={`num ${styles.howNum}`}>3</span>
                <b>{how.step3Title}</b>
                <span>{how.step3Body}</span>
              </li>
            </ol>
          </div>
        </section>

        <section id="faq" className={styles.faq}>
          <h2 className="section-title">{faq.title}</h2>
          <div className={styles.faqList}>
            {(
              [
                [faq.q1, faq.a1],
                [faq.q2, faq.a2],
                [faq.q3, faq.a3],
                [faq.q4, faq.a4],
              ] as const
            ).map(([q, a]) => (
              <details key={q} className={styles.faqItem}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <InviteCodeForm messages={messages} locale={locale} />

        <section id="start" className={styles.cta}>
          <div className={styles.ctaCard}>
            <div>
              <h2>{cta.title}</h2>
              <p>{cta.lead}</p>
            </div>
            <a href={appLoginUrl("create-club")} className="btn btn-primary">
              {cta.start}
            </a>
          </div>
        </section>
      </main>
      <SiteFooter locale={locale} messages={messages} />
    </div>
  );
}

function CheckIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-brand)"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function GolfIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-brand)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 18V3l6 3-6 3" />
      <path d="M8 21h8" />
      <circle cx="12" cy="20" r="1" />
    </svg>
  );
}

function BallIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-brand)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3.5 9c5 1 12 1 17 0M3.5 15c5-1 12-1 17 0" />
    </svg>
  );
}

function BadmintonIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-brand)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 21l5-9 5 9" />
      <path d="M9.5 15.5h5" />
      <circle cx="12" cy="6" r="3" />
      <path d="M12 9v3" />
    </svg>
  );
}

function OpsIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="var(--color-brand)"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M8 14h3M8 17h6" />
    </svg>
  );
}
