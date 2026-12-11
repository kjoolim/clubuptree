/** 목업 Landing SVG 로고 (색은 CSS 변수) */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="var(--color-brand)" />
      <path d="M14 5l6 7h-12zM14 9l7.5 8h-15z" fill="var(--color-on-brand)" />
      <path d="M14 5l3 3.5h-6z" fill="var(--color-accent)" />
      <rect x="12.8" y="17" width="2.4" height="6" rx="1" fill="var(--color-on-brand)" />
    </svg>
  );
}
