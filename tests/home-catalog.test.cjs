const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../src/components/home/homeCatalog.ts'), 'utf8');
const rules = {};
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('exports', js)(rules);
const { visibleCoupons, bannerService, previewServices, quickAddMinutes, rupees } = rules;

test('home shows only active, usable coupons inside their validity window', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const code = { code: 'SAVE', discountType: 'FIXED_AMOUNT', discountVal: 25,
    validFrom: '2026-11-30T12:00:00Z', validUntil: '2026-12-01T12:00:00Z' };
  const percent = { code: 'FIRST', discountType: 'PERCENTAGE', discountVal: 5, usageLimit: 3, timesUsed: 2 };
  assert.deepEqual(visibleCoupons([code, percent, { ...code, isActive: false },
    { ...code, validUntil: code.validFrom }, { ...code, validFrom: code.validUntil },
    { ...code, validUntil: 'invalid' }, { ...code, code: '  ' }, { ...code, discountVal: 0 },
    { ...percent, timesUsed: 3 }, { ...percent, discountType: 'OTHER' }], now), [code, percent]);
});

test('the home row prioritizes featured services with the current pincode prices and no duplicates', () => {
  const list = ['a', 'b', 'c', 'd'].map(serviceId => ({ serviceId, basePrice: 399 }));
  const featured = [{ serviceId: 'elsewhere' }, { serviceId: 'c', basePrice: 599 }, list[2]];
  assert.deepEqual(previewServices(list, featured, 3), [list[2], list[0], list[1]]);
  assert.deepEqual(previewServices([], featured, 3), []);
});

test('a banner cannot open a service outside the active catalog', () => {
  const local = { serviceId: 'here' };
  assert.equal(bannerService({ targetType: 'SERVICE', targetId: 'here' }, [local]), local);
  assert.equal(bannerService({ targetType: 'SERVICE', targetId: 'other' }, [local]), undefined);
  assert.equal(bannerService({ targetType: 'URL', targetId: 'here' }, [local]), undefined);
});

test('one-tap add preserves short fixed service durations and defers quotes and rate options', () => {
  const service = { pricingType: 'FIXED', basePrice: 39, estimatedMinutes: 10 };
  assert.equal(quickAddMinutes(service), 10);
  assert.equal(quickAddMinutes({ ...service, defaultDurationMinutes: 5 }), 5);
  for (const change of [{ pricingType: 'HOURLY' }, { pricingType: 'STARTING_FROM' },
    { basePrice: 0 }, { basePrice: NaN }, { minDurationMinutes: 20 }, { maxDurationMinutes: 5 },
    { estimatedMinutes: 0 }, { additionalIntervalPrice: 15 }, { status: 'ARCHIVED' },
    { serviceableForPincode: false }, { isActive: false }, { requireConfirmedQuote: true },
    { instantBookingEnabled: false, scheduledBookingEnabled: false }]) {
    assert.equal(quickAddMinutes({ ...service, ...change }), null, JSON.stringify(change));
  }
});

test('service and cart prices use Indian grouping and preserve paise', () => {
  assert.equal(rupees(1499), '₹1,499');
  assert.equal(rupees(123456.75), '₹1,23,456.75');
});
