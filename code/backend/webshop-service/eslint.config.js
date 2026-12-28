/**
 * ESLint flat config. Every service keeps its own identical copy so it can run on its own.
 *
 * Exception: the last block is webshop-only. It enforces WS-TR003 (US-WS-04 AC3):
 * the webshop talks to other services only through its own API and RabbitMQ.
 *
 * @type {import('eslint').Linter.Config[]}
 */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const NO_HTTP_MESSAGE =
  'WS-TR003: webshop-service may not make HTTP calls to other services. Use RabbitMQ (src/messaging) instead.';

/** HTTP clients the webshop may not import. Keep in sync with tests/noHttpClients.test.ts. */
const HTTP_CLIENTS = ['axios', 'node-fetch', 'undici', 'got', 'http', 'https', 'node:http', 'node:https'];

export default [
  { ignores: ['dist/', 'coverage/', 'src/generated/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { rules: { 'no-undef': 'off', '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
  // Webshop-only (see above)
  {
    rules: {
      'no-restricted-imports': ['error', { paths: HTTP_CLIENTS.map((name) => ({ name, message: NO_HTTP_MESSAGE })) }],
      'no-restricted-globals': ['error', { name: 'fetch', message: NO_HTTP_MESSAGE }],
    },
  },
];
