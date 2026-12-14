import eslint from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/.expo/**",
      "**/coverage/**",
      "**/web-build/**",
      "**/dist-screens/**",
      "**/test-results/**",
      "**/playwright-report/**",
      "supabase/**",
      "scripts/**",
      "apps/mobile/public/sw.js",
      "apps/web/src/styles/tokens.css",
      "apps/web/next-env.d.ts",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    files: ["apps/mobile/e2e-web/**/*.mjs", "apps/web/scripts/**/*.{js,mjs}", "apps/web/src/**/*.test.mjs"],
    languageOptions: {
      globals: { process: "readonly", console: "readonly", URL: "readonly" },
    },
  },
  {
    files: ["apps/web/e2e/**/*.{ts,tsx}"],
    languageOptions: {
      globals: { process: "readonly", console: "readonly" },
    },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    files: ["apps/mobile/**/*.{ts,tsx}", "apps/web/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      // 예전엔 플러그인 자체가 없어 LoginScreen #300(훅 수 감소)을 못 잡았다
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    files: ["apps/mobile/**/*.{ts,tsx}"],
    rules: {
      // expo-font asset loading uses require()
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    files: ["apps/mobile/metro.config.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { require: "readonly", module: "writable", __dirname: "readonly" },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
