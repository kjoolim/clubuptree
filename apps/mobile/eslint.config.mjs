import { baseConfig } from '@clubuptree/config/eslint/base';

/** @type {import('eslint').Linter.Config[]} */
export default [
  ...baseConfig,
  {
    ignores: ['.expo/**', 'android/**', 'ios/**', 'dist/**'],
  },
  {
    files: ['app/_layout.tsx'],
    rules: {
      // expo-font는 정적 require로 번들한다
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
];
