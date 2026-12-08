import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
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

console.log(`copied packages/core/src → supabase/functions/_shared/core`);
