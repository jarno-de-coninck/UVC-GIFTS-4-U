import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const NO_HTTP_MESSAGE =
  'WH-TR004: warehouse-service may not make HTTP calls to other services. Use RabbitMQ instead.';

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
