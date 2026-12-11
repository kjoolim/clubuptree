import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const localesRoot = join(root, 'apps/mobile/src/locales');
const webLocalesRoot = join(root, 'apps/web/src/locales');
const locales = ['ko', 'en'];

function flatten(obj, prefix = '') {
  /** @type {string[]} */
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      keys.push(...flatten(value, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

const missing = [];

const namespaces = readdirSync(join(localesRoot, 'ko'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''));

for (const ns of namespaces) {
  /** @type {Record<string, string[]>} */
  const byLocale = {};
  for (const locale of locales) {
    const raw = JSON.parse(readFileSync(join(localesRoot, locale, `${ns}.json`), 'utf8'));
    byLocale[locale] = flatten(raw).sort();
  }
  const [base, ...rest] = locales;
  for (const locale of rest) {
    const baseKeys = new Set(byLocale[base]);
    const localeKeys = new Set(byLocale[locale]);
    for (const key of baseKeys) {
      if (!localeKeys.has(key)) missing.push(`mobile ${locale}/${ns}: missing ${key}`);
    }
    for (const key of localeKeys) {
      if (!baseKeys.has(key)) missing.push(`mobile ${base}/${ns}: missing ${key} (present in ${locale})`);
    }
  }
}

/** apps/web 단일 파일 카탈로그 (T-080) */
{
  /** @type {Record<string, string[]>} */
  const byLocale = {};
  for (const locale of locales) {
    const raw = JSON.parse(readFileSync(join(webLocalesRoot, `${locale}.json`), 'utf8'));
    byLocale[locale] = flatten(raw).sort();
  }
  const [base, ...rest] = locales;
  for (const locale of rest) {
    const baseKeys = new Set(byLocale[base]);
    const localeKeys = new Set(byLocale[locale]);
    for (const key of baseKeys) {
      if (!localeKeys.has(key)) missing.push(`web ${locale}: missing ${key}`);
    }
    for (const key of localeKeys) {
      if (!baseKeys.has(key)) missing.push(`web ${base}: missing ${key} (present in ${locale})`);
    }
  }
}

if (missing.length > 0) {
  console.error('i18n 키 불일치:');
  for (const line of missing) console.error(`- ${line}`);
  process.exit(1);
}

console.log(`i18n 키 검사 통과 (mobile: ${namespaces.join(', ')}; web)`);
