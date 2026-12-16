// @ts-check
import eslint from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'eslint.config.mjs',
      'dist/**',
      'generated/**',
      'coverage/**',
      'node_modules/**',
      'baml_client/**',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintConfigPrettier,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      // Zod/Prisma/LangChain payloads cross module boundaries as `any` in
      // several places and get validated later by Zod schemas; banning
      // `any` outright would force casts that are less honest than the type.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      // Pervasive on the Prisma/Qdrant/LangChain/Supabase SDK boundaries,
      // which this project doesn't control the typings of, and in Jest
      // mocks of them; type-checked linting flags these constantly without
      // the fixes being real bugs. Kept visible as warnings instead of
      // silenced, so genuinely new unsafe code is still visible in review.
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      '@typescript-eslint/no-unnecessary-type-assertion': 'warn',
      '@typescript-eslint/unbound-method': 'warn',
      '@typescript-eslint/require-await': 'warn',
      '@typescript-eslint/no-require-imports': 'warn',
      // Matches the leading-underscore convention already used across this
      // codebase (e.g. LangGraph node params, drain loops in tests) to mark
      // a binding as intentionally unused. Severity stays at the
      // typescript-eslint default (warn) rather than escalating to error.
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
);
