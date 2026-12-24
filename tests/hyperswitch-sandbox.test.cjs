const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openHyperswitchSandboxCheckout } = require('../src/services/hyperswitchSandbox.ts');

const good = 'https://sandbox.hyperswitch.io/payment_link/test';

test('disabled checkout does not launch a browser', async () => {
  await assert.rejects(openHyperswitchSandboxCheckout(good, false, async () => assert.fail()));
});
test('official HTTPS sandbox link remains pending after opening', async () => {
  const opened = [];
  assert.equal(await openHyperswitchSandboxCheckout(good, true, async u => opened.push(u)), 'PENDING_VERIFICATION');
  assert.deepEqual(opened, [good]);
});
for (const bad of [
  'https://api.hyperswitch.io/payment_link/test',
  'http://sandbox.hyperswitch.io/payment_link/test',
  'https://sandbox.hyperswitch.io.evil.example/payment_link/test',
  'https://sandbox.hyperswitch.io:8443/payment_link/test',
  'https://user:pass@sandbox.hyperswitch.io/payment_link/test',
  'upi://pay?pa=fake@example',
  'https://sandbox.hyperswitch.io/payments/test',
]) test('reject ' + bad.replace('user:pass@',''), async () => {
  await assert.rejects(openHyperswitchSandboxCheckout(bad, true, async () => assert.fail()));
});
test('browser failure propagates without success status', async () => {
  await assert.rejects(openHyperswitchSandboxCheckout(good, true, async () => { throw new Error('cancel'); }));
});
