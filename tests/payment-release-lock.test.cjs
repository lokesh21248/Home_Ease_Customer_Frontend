const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getWalletData, addWalletMoney, deductWalletMoney } = require('../src/services/walletService.ts');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('local wallet cannot manufacture balances, top-ups or deductions', async () => {
  assert.deepEqual(await getWalletData(), { balance: 0, currency: '₹', transactions: [] });
  await assert.rejects(addWalletMoney(500), /unavailable/);
  await assert.rejects(deductWalletMoney(10), /unavailable/);
  assert.deepEqual(await getWalletData(), { balance: 0, currency: '₹', transactions: [] });
});

test('all booking submission payloads are locked to COD', () => {
  const summary = read('app/booking/summary.tsx');
  assert.match(summary, /cart\.paymentMethod && cart\.paymentMethod !== 'COD'/);
  assert.equal((summary.match(/paymentMethod: 'COD' as const/g) || []).length, 2);
  assert.doesNotMatch(summary, /id: '(UPI|WALLET|CARD|NET_BANKING)'|deductMoney\(/);
  assert.match(read('app/profile/wallet.tsx'), /Wallet unavailable/);
});
