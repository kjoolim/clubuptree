import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { generateTokensCss } from "./gen-tokens-css.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("gen-tokens-css", () => {
  it("tokens.ts에서 브랜드·간격 CSS 변수를 만든다", () => {
    const source = readFileSync(join(root, "docs/design/tokens.ts"), "utf8");
    const css = generateTokensCss(source);
    assert.match(css, /--color-brand:\s*#1f5c45;/);
    assert.match(css, /--color-bg:\s*#f7f5f0;/);
    assert.match(css, /--color-line-soft:\s*#efebe2;/);
    assert.match(css, /--space-4:\s*16px;/);
    assert.match(css, /--radius-md:\s*14px;/);
    assert.match(css, /--radius-card:\s*18px;/);
    assert.match(css, /--text-body-size:\s*17px;/);
    assert.match(css, /--text-section-label-size:\s*12px;/);
    assert.match(css, /GENERATED from docs\/design\/tokens\.ts/);
    assert.match(css, /color-scheme:\s*light;/);
    assert.doesNotMatch(css, /prefers-color-scheme:\s*dark/);
    assert.match(css, /\.theme-dark\s*\{/);
  });
});
