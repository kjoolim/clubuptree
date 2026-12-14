#!/usr/bin/env node
/**
 * Stamp apps/mobile/dist/sw.js with a deploy build id so browsers detect SW updates.
 * Uses GITHUB_SHA when present; otherwise a timestamp. Never embeds secrets.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const swPath = resolve(root, 'apps/mobile/dist/sw.js');

if (!existsSync(swPath)) {
  console.error(`stamp-sw-build: missing ${swPath}`);
  process.exit(1);
}

const id =
  (process.env.GITHUB_SHA && process.env.GITHUB_SHA.slice(0, 12)) ||
  process.env.SW_BUILD_ID ||
  `local-${Date.now()}`;

const src = readFileSync(swPath, 'utf8');
if (!src.includes('__SW_BUILD_ID__')) {
  console.warn('stamp-sw-build: placeholder __SW_BUILD_ID__ not found — left unchanged');
  process.exit(0);
}

writeFileSync(swPath, src.replaceAll('__SW_BUILD_ID__', id));
console.log(`stamp-sw-build: SW_BUILD_ID=${id}`);
