// @ts-check
import js from '@eslint/js'
import tseslint from 'typescript-eslint'

/** Lint TypeScript de l'API et du package partagé. Le front Vue sera ajouté avec @nuxt/eslint. */
export default tseslint.config(
  { ignores: ['**/dist/**', '**/.output/**', '**/.nuxt/**', '**/node_modules/**', 'apps/web/**'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['**/test/**'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
)
