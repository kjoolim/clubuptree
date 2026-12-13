/**
 * docs/design/tokens.ts → src/styles/tokens.css (생성 파일 — 손으로 수정 금지)
 * T-080 / AGENTS.md 규칙 6 · 50-web.mdc
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const tokensPath = join(root, "docs/design/tokens.ts");
const outPath = join(dirname(fileURLToPath(import.meta.url)), "../src/styles/tokens.css");

/** @param {string} source @param {string} name */
function extractObject(source, name) {
  const re = new RegExp(`const ${name} = \\{([\\s\\S]*?)\\} as const;`);
  const m = source.match(re);
  if (!m) throw new Error(`${name} 객체를 tokens.ts에서 찾지 못했어요`);
  /** @type {Record<string, string | number>} */
  const out = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^\s*([A-Za-z0-9_]+):\s*(.+?),?\s*$/);
    if (!kv) continue;
    const key = kv[1];
    let raw = kv[2].trim().replace(/,$/, "");
    if (raw.startsWith('"') || raw.startsWith("'")) {
      out[key] = raw.slice(1, -1);
    } else if (/^-?\d+(\.\d+)?$/.test(raw)) {
      out[key] = Number(raw);
    }
  }
  return out;
}

/** @param {string} source @param {string} name */
function extractNestedText(source, name) {
  const re = new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const;`);
  const m = source.match(re);
  if (!m) throw new Error(`${name}을 tokens.ts에서 찾지 못했어요`);
  /** @type {Record<string, { fontSize: number; lineHeight: number }>} */
  const out = {};
  const blockRe = /([A-Za-z0-9_]+):\s*\{([^}]+)\}/g;
  let match;
  while ((match = blockRe.exec(m[1]))) {
    const key = match[1];
    const fontSize = Number(/fontSize:\s*(\d+)/.exec(match[2])?.[1]);
    const lineHeight = Number(/lineHeight:\s*(\d+)/.exec(match[2])?.[1]);
    if (Number.isFinite(fontSize) && Number.isFinite(lineHeight)) {
      out[key] = { fontSize, lineHeight };
    }
  }
  return out;
}

export function generateTokensCss(source) {
  const light = extractObject(source, "light");
  const dark = extractObject(source, "dark");
  const space = extractObject(source, "space");
  const size = extractObject(source, "size");
  const radius = extractObject(source, "radius");
  const text = extractNestedText(source, "text");

  const colorLines = Object.entries(light)
    .map(([k, v]) => `  --color-${kebab(k)}: ${v};`)
    .join("\n");
  const darkLines = Object.entries(dark)
    .map(([k, v]) => `  --color-${kebab(k)}: ${v};`)
    .join("\n");
  const spaceLines = Object.entries(space)
    .map(([k, v]) => `  --space-${k}: ${v}px;`)
    .join("\n");
  const sizeLines = Object.entries(size)
    .map(([k, v]) => `  --size-${kebab(k)}: ${v}px;`)
    .join("\n");
  const radiusLines = Object.entries(radius)
    .map(([k, v]) => `  --radius-${k}: ${v}px;`)
    .join("\n");
  const textLines = Object.entries(text)
    .map(
      ([k, v]) =>
        `  --text-${kebab(k)}-size: ${v.fontSize}px;\n  --text-${kebab(k)}-line: ${v.lineHeight}px;`,
    )
    .join("\n");

  return `/* GENERATED from docs/design/tokens.ts — do not edit by hand. Run: pnpm --filter @clubuptree/web tokens:css */
:root {
  color-scheme: light;
${colorLines}
${spaceLines}
${sizeLines}
${radiusLines}
${textLines}
  --font-sans: "Pretendard", "Noto Sans KR", system-ui, sans-serif;
  --shadow-card: 0 1px 3px rgba(22, 33, 28, 0.06);
  --shadow-float: 0 24px 48px rgba(22, 33, 28, 0.18);
}

/* 파일럿 라이트 고정(06 §5). prefers-color-scheme로 바꾸지 않음.
   다크 재개 시 .theme-dark에 클래스 부여하거나 @media를 다시 켠다. */
.theme-dark {
${darkLines}
}
`;
}

/** @param {string} name */
function kebab(name) {
  return name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
}

const entry = process.argv[1] ? fileURLToPath(new URL(process.argv[1], "file:")) : "";
const self = fileURLToPath(import.meta.url);
if (entry === self) {
  const source = readFileSync(tokensPath, "utf8");
  const css = generateTokensCss(source);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, css);
  console.log(`wrote ${outPath}`);
}
