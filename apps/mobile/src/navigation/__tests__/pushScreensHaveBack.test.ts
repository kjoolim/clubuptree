import fs from 'node:fs';
import path from 'node:path';

/**
 * CLU-201: push 화면(클럽·일정 스택 등)에 헤더 back/close가 있는지 라우트→화면 소스로 검사.
 * 단언 약화 금지 — 매칭 실패 시 파일 경로를 그대로 노출한다.
 */

const MOBILE_ROOT = path.resolve(__dirname, '../../..');
const APP_ROOT = path.join(MOBILE_ROOT, 'app');

/** 탭·인증·키오스크·초대 착지 등 back이 없거나 다른 패턴인 라우트 */
const EXCLUDED = [
  /(^|\/)\(tabs\)\//,
  /(^|\/)_layout\.tsx$/,
  /(^|\/)\+not-found\.tsx$/,
  /(^|\/)index\.tsx$/,
  /(^|\/)login\.tsx$/,
  /(^|\/)onboarding\.tsx$/,
  /(^|\/)start\.tsx$/,
  /(^|\/)setup-profile\.tsx$/,
  /(^|\/)account-link\.tsx$/,
  /(^|\/)auth\//,
  /(^|\/)display\//,
  /(^|\/)a\//,
  /(^|\/)invite\//,
  /(^|\/)roster\/claim\//,
];

const LEADING_NAV_RE =
  /kind:\s*['"]back['"]|kind:\s*['"]close['"]|backLabel\s*=/;

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) out.push(...walkTsx(full));
    else if (name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

function isExcluded(rel: string): boolean {
  const norm = rel.split(path.sep).join('/');
  return EXCLUDED.some((re) => re.test(norm));
}

function resolveScreenFile(routeFile: string): string | null {
  const src = fs.readFileSync(routeFile, 'utf8');
  const matches = [...src.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)];
  for (const m of matches) {
    const spec = m[1]!;
    if (!spec.includes('/features/') && !spec.includes('screens/')) continue;
    const base = path.resolve(path.dirname(routeFile), spec);
    for (const cand of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx')]) {
      if (fs.existsSync(cand)) return cand;
    }
  }
  return null;
}

describe('push 화면 헤더 back (CLU-201)', () => {
  const routeFiles = walkTsx(APP_ROOT)
    .map((abs) => ({ abs, rel: path.relative(APP_ROOT, abs) }))
    .filter(({ rel }) => !isExcluded(rel))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  it('검사 대상 라우트가 비어 있지 않다', () => {
    expect(routeFiles.length).toBeGreaterThan(20);
  });

  it.each(routeFiles.map((r) => [r.rel, r.abs] as const))(
    '%s → 화면에 back 또는 close leading',
    (_rel, abs) => {
      const screen = resolveScreenFile(abs);
      expect(screen).not.toBeNull();
      const screenSrc = fs.readFileSync(screen!, 'utf8');
      expect(LEADING_NAV_RE.test(screenSrc)).toBe(true);
    },
  );
});
