/**
 * ESLint flat config. Every service keeps its own copy of the shared rules so it can run on its own,
 * plus a webshop-only block that blocks HTTP clients (WS-TR003).
 *
 * @type {import('eslint').Linter.Config[]}
 */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const NO_HTTP_MESSAGE =
  'WS-TR003: webshop-service may not make HTTP calls to other services. It gets stock and delivery times through RabbitMQ.';

// Keep in sync with tests/noHttpClients.test.ts
const HTTP_CLIENTS = ['axios', 'node-fetch', 'undici', 'got', 'http', 'https', 'node:http', 'node:https'];

export default [
  { ignores: ['dist/', 'coverage/', 'src/generated/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { rules: { 'no-undef': 'off', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
  {
    rules: {
      'no-restricted-imports': ['error', { paths: HTTP_CLIENTS.map((name) => ({ name, message: NO_HTTP_MESSAGE })) }],
      'no-restricted-globals': ['error', { name: 'fetch', message: NO_HTTP_MESSAGE }],
    },
  },
];
