#!/usr/bin/env node

/**
 * API GATEWAY SMOKE TEST
 *
 * Run the gateway first: npm run dev
 * Make sure dhl-service (port 4005) is also running.
 * Then run: npm run test:api
 *
 * Targets http://localhost:$PORT (default 3000), or BASE_URL if set.
 */

import 'dotenv/config';

const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

async function request(method, path) {
  const res = await fetch(`${BASE}${path}`, { method });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

const tests = [
  { name: 'Health check', expect: 200, fn: () => request('GET', '/health') },
  { name: 'GET /api/dhl/health -> dhl-service (prefix removed)', expect: 200, fn: () => request('GET', '/api/dhl/health') },
  { name: 'Unknown route', expect: 404, fn: () => request('GET', '/does-not-exist') },
];

async function runTests() {
  console.log('\nAPI GATEWAY SMOKE TEST\n');
  console.log(`Target: ${BASE}\n`);

  let failed = 0;
  for (const test of tests) {
    try {
      const result = await test.fn();
      const ok = result.status === test.expect;
      if (!ok) failed++;
      console.log(`${ok ? 'OK  ' : 'FAIL'} ${test.name} (got ${result.status}, expected ${test.expect})`);
      if (!ok) console.log(`     ${JSON.stringify(result.data)}`);
    } catch (error) {
      console.log(`\nConnection error: ${error.cause?.code || error.message}`);
      console.log(`Make sure the gateway is running at ${BASE} (npm run dev)\n`);
      process.exit(1);
    }
  }

  console.log(`\n${tests.length - failed}/${tests.length} passed\n`);
  process.exit(failed ? 1 : 0);
}

runTests();
