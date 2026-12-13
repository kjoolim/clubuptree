import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'packages/core/src');
const target = join(root, 'supabase/functions/_shared/core');

if (!existsSync(source)) {
  console.error('packages/core/src 가 없어요');
  process.exit(1);
}

mkdirSync(dirname(target), { recursive: true });
rmSync(target, { recursive: true, force: true });
cpSync(source, target, {
  recursive: true,
  filter: (path) => !path.endsWith('.test.ts') && !path.endsWith('.gitkeep'),
});

/** Deno Edge는 Node ESM의 `.js` 확장자를 `.ts` 파일로 해석하지 않음 → 복사본만 재작성 */
function rewriteJsImportsToTs(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      rewriteJsImportsToTs(path);
      continue;
    }
    if (!path.endsWith('.ts')) continue;
    const before = readFileSync(path, 'utf8');
    const after = before.replace(
      /(from\s+['"][^'"]+)\.js(['"])/g,
      '$1.ts$2',
    );
    if (after !== before) writeFileSync(path, after);
  }
}

rewriteJsImportsToTs(target);

console.log(`copied packages/core/src → supabase/functions/_shared/core (Deno .ts imports)`);
