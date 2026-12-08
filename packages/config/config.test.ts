import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import prettierConfig from './prettier.config.js';

const root = dirname(fileURLToPath(import.meta.url));

describe('packages/config 공유 설정', () => {
  it('tsconfig base는 strict: true 이다', () => {
    const raw = readFileSync(join(root, 'tsconfig/base.json'), 'utf8');
    const tsconfig = JSON.parse(raw) as { compilerOptions: { strict?: boolean } };

    expect(tsconfig.compilerOptions.strict).toBe(true);
  });

  it('prettier printWidth는 100이다', () => {
    expect(prettierConfig.printWidth).toBe(100);
  });

  it('package exports에 eslint·prettier·tsconfig가 있다', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
      exports: Record<string, string>;
    };

    expect(pkg.exports['./tsconfig/base.json']).toBe('./tsconfig/base.json');
    expect(pkg.exports['./eslint/base']).toBe('./eslint/base.js');
    expect(pkg.exports['./prettier']).toBe('./prettier.config.js');
  });
});
