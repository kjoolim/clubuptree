import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function assert(condition, message) {
  if (!condition) failures.push(message);
}

assert(existsSync(join(root, "pnpm-workspace.yaml")), "pnpm-workspace.yaml 필요");
assert(existsSync(join(root, "packages/config/package.json")), "packages/config 필요");
assert(existsSync(join(root, ".editorconfig")), ".editorconfig 필요");
assert(existsSync(join(root, ".gitignore")), ".gitignore 필요");
assert(existsSync(join(root, ".env.example")), ".env.example 필요");

const workspace = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8");
assert(workspace.includes("apps/*"), "workspace에 apps/* 필요");
assert(workspace.includes("packages/*"), "workspace에 packages/* 필요");

const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
for (const script of ["lint", "typecheck", "test"]) {
  assert(typeof rootPkg.scripts?.[script] === "string", `루트 scripts.${script} 필요`);
}

const tsconfigPath = existsSync(join(root, "packages/config/tsconfig.base.json"))
  ? join(root, "packages/config/tsconfig.base.json")
  : join(root, "packages/config/tsconfig/base.json");
assert(existsSync(tsconfigPath), "packages/config tsconfig base 필요");
const tsconfig = JSON.parse(readFileSync(tsconfigPath, "utf8"));
assert(tsconfig.compilerOptions?.strict === true, "tsconfig strict: true 필요");

if (failures.length > 0) {
  console.error("T-001 모노레포 검증 실패:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log("T-001 모노레포 뼈대 검증 통과");
