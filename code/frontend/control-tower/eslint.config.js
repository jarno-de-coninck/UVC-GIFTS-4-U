/**
 * ESLint flat config: the same rules as the backend services, plus the Svelte rules for `.svelte` files.
 *
 * @type {import('eslint').Linter.Config[]}
 */
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['build/', '.svelte-kit/', 'coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs.recommended,
  // The app runs in the browser; vite.config.ts and this file run in Node
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  // TypeScript inside <script lang="ts"> of Svelte components
  { files: ['**/*.svelte', '**/*.svelte.ts'], languageOptions: { parserOptions: { parser: tseslint.parser } } },
  { rules: { 'no-undef': 'off', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
];
