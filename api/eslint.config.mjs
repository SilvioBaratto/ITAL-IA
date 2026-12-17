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
      // a binding as intentionally unused.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
    },
  },
  {
    // TypeScript 6's catch variables are `unknown` (was effectively `any`
    // under this project's pre-upgrade tsconfig), and ESLint 10's
    // `recommended` config added `preserve-caught-error`; both now flag
    // long-standing code in these files. auth.service.ts is untouched until
    // Wave 5, and the chatbot/llm/qdrant modules are out of scope for the
    // whole migration, so the real fixes land with those modules' own
    // passes instead of being forced here. Kept visible as warnings rather
    // than silenced outright.
    files: [
      'src/modules/auth/auth.service.ts',
      'src/modules/chatbot/**/*.ts',
      'src/modules/llm/**/*.ts',
      'src/modules/qdrant/**/*.ts',
    ],
    rules: {
      '@typescript-eslint/restrict-template-expressions': 'warn',
      'preserve-caught-error': 'warn',
    },
  },
);
