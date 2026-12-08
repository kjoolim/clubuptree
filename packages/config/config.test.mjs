import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

describe("packages/config 공유 설정", () => {
  it("tsconfig base는 strict: true 이다", () => {
    const raw = readFileSync(join(root, "tsconfig.base.json"), "utf8");
    const tsconfig = JSON.parse(raw);
    assert.equal(tsconfig.compilerOptions.strict, true);
  });

  it("package exports에 tsconfig·eslint가 있다", () => {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    assert.equal(pkg.exports["./tsconfig.base.json"], "./tsconfig.base.json");
    assert.equal(pkg.exports["./eslint"], "./eslint/index.js");
  });
});
