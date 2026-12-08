import { baseConfig } from '@clubuptree/config/eslint/base';

export default [
  ...baseConfig,
  {
    ignores: ['dist/**', 'coverage/**'],
  },
];
