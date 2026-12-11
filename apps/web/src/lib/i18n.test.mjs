import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../locales");

function flatten(obj, prefix = "") {
  /** @type {string[]} */
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...flatten(value, next));
    } else {
      keys.push(next);
    }
  }
  return keys;
}

describe("web i18n", () => {
  it("ko·en 키가 같다", () => {
    const ko = JSON.parse(readFileSync(join(dir, "ko.json"), "utf8"));
    const en = JSON.parse(readFileSync(join(dir, "en.json"), "utf8"));
    const koKeys = flatten(ko).sort();
    const enKeys = flatten(en).sort();
    assert.deepEqual(enKeys, koKeys);
  });
});
