// Cấu hình ESLint duy nhất của repo (frontend/ và backend/ đều dùng cấu hình này): `npx eslint .` kiểm cả frontend (React) và backend/scripts (Node).
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules', '**/dist', '**/coverage', 'release', 'data', 'backups', 'uploads', 'imports', 'logs',
      'frontend/public', 'frontend/e2e/.data', 'frontend/test-results', 'frontend/playwright-report',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  {
    files: ['backend/**/*.{ts,js,mjs}', 'scripts/**/*.{js,mjs}', 'frontend/e2e/**/*.{ts,mjs}', 'frontend/playwright.config.ts', '*.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Test được phép dùng `any` cho phản hồi supertest/JSON không có kiểu.
    files: ['backend/tests/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['scripts/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['frontend/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-console': 'error',
    },
  },
);
