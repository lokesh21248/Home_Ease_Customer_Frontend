/* global __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

require.extensions['.ts'] = function compile(module, filename) {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};

const { bookingIdFromPath, usableAccess, withAccess, findAccess } = require('../src/services/guestAccessRules.ts');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const NOW = Date.parse('2030-01-01T00:00:00Z');
const access = (bookingId, expiresAt = '2030-01-08T00:00:00Z') => ({ bookingId, token: 'h.p.s', expiresAt });

test('a request is matched to the one booking it is about', () => {
  for (const p of [
    `/bookings/${A}`, `/bookings/${A}/status`, `/bookings/${A}/service-pin`, `/bookings/${A}/cancel`,
    `/tracking/${A}`, `/tracking/${A}/route?reason=INITIAL`, `/tracking/latest/${A}`,
    `/tracking/distance?bookingId=${A}&customerLat=1`, `/api/v1/bookings/${A.toUpperCase()}`,
  ]) {
    assert.equal(bookingIdFromPath(p), A, p);
  }
  for (const p of ['/bookings', '/bookings/my-bookings', '/user/addresses', '/guest/bookings', `/workers/${A}`,
    `/bookings/${A}extra`]) {
    assert.equal(bookingIdFromPath(p), null, p);
  }
});

test('one booking never uses another booking\'s credential', () => {
  const list = withAccess(withAccess([], access(A), NOW), access(B), NOW);
  assert.equal(findAccess(list, A, NOW).bookingId, A);
  assert.equal(findAccess(list, B, NOW).bookingId, B);
  assert.equal(findAccess(list, '33333333-3333-4333-8333-333333333333', NOW), null);
});

test('expired and malformed credentials are not used', () => {
  const stored = [access(A, '2029-12-31T00:00:00Z'), { bookingId: B }, null, access(B)];
  assert.deepEqual(usableAccess(stored, NOW).map((a) => a.bookingId), [B]);
  assert.deepEqual(usableAccess('corrupt', NOW), []);
});

test('saving again replaces the booking\'s credential and the list stays bounded', () => {
  let list = withAccess([], access(A), NOW);
  list = withAccess(list, { ...access(A), token: 'n.e.w' }, NOW);
  assert.equal(list.length, 1);
  assert.equal(list[0].token, 'n.e.w');
  for (let i = 0; i < 60; i++) {
    list = withAccess(list, access(`${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`), NOW);
  }
  assert.equal(list.length, 50);
});

test('without customer sign-in there is no route to a login, OTP or signup screen', () => {
  assert.match(read('app/(auth)/_layout.tsx'), /if \(!CUSTOMER_AUTH_ENABLED\) return <Redirect href="\/\(tabs\)" \/>;/);
  assert.match(read('src/config/features.ts'), /EXPO_PUBLIC_CUSTOMER_AUTH_ENABLED === 'true'/);
  assert.match(read('app/booking/summary.tsx'), /if \(CUSTOMER_AUTH_ENABLED\) await ensureGuestSession\(\)/);
  assert.doesNotMatch(read('src/api/client.ts'), /Please sign in before accessing this booking[^']*', 401\);\s*\}\s*headers\.Authorization = `Bearer \$\{access/);
});

test('anonymous bookings use the guest endpoint and keep the returned credential', () => {
  const client = read('src/api/client.ts');
  assert.match(client, /'\/guest\/bookings'/);
  assert.match(client, /await saveGuestAccess\(\{/);
  assert.match(client, /bookingType: 'SCHEDULED'/);
  assert.match(client, /getAuthHeaders\(requiresAuth, bookingIdFromPath\(endpoint\)\)/);
  assert.match(read('src/hooks/useLiveTracking.ts'), /getAuthHeaders\(true, id\)/);
});
