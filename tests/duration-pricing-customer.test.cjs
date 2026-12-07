const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '..');

function loadDurationPricingModule() {
  const source = fs.readFileSync(path.join(ROOT, 'src/services/durationPricing.ts'), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const moduleObj = { exports: {} };
  const fn = new Function('exports', 'require', 'module', transpiled);
  fn(moduleObj.exports, require, moduleObj);
  return moduleObj.exports;
}

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('formatReadableDuration formats minutes and hours properly', () => {
  const mod = loadDurationPricingModule();
  assert.equal(mod.formatReadableDuration(30), '30 minutes');
  assert.equal(mod.formatReadableDuration(60), '1 hour');
  assert.equal(mod.formatReadableDuration(90), '1 hour 30 minutes');
  assert.equal(mod.formatReadableDuration(120), '2 hours');
  assert.equal(mod.formatReadableDuration(135), '2 hours 15 minutes');
});

test('normalizeDurationOptions prefers active backend durationOptions and sorts cleanly', () => {
  const mod = loadDurationPricingModule();
  const options = mod.normalizeDurationOptions({
    defaultDurationMinutes: 90,
    durationOptions: [
      { durationId: 'd-2', minutes: 90, label: '90 min', price: 699, active: true, displayOrder: 2 },
      { durationId: 'd-3', minutes: 120, label: '2 hr', price: 899, active: false, displayOrder: 3 },
      { durationId: 'd-1', minutes: 60, label: '1 hr', price: 499, active: true, displayOrder: 1 },
    ],
  });

  assert.equal(options.length, 2);
  assert.equal(options[0].durationId, 'd-1');
  assert.equal(options[0].label, '1 hour');
  assert.equal(options[0].price, 499);
  assert.equal(options[1].durationId, 'd-2');
  assert.equal(options[1].label, '1 hour 30 minutes');

  const picked = mod.pickDefaultDurationOption(options, { defaultDurationMinutes: 90 });
  assert.equal(picked.durationId, 'd-2');
});

test('computeIntervalPriceForMinutes supports HOURLY and BASE_PLUS_ADDITIONAL pricing rules', () => {
  const mod = loadDurationPricingModule();
  assert.equal(
    mod.computeIntervalPriceForMinutes(90, {
      pricingType: 'HOURLY',
      hourlyPrice: 400,
      minDurationMinutes: 60,
    }),
    600
  );

  assert.equal(
    mod.computeIntervalPriceForMinutes(120, {
      pricingType: 'BASE_PLUS_ADDITIONAL',
      basePrice: 500,
      minDurationMinutes: 60,
      durationIntervalMinutes: 30,
      additionalIntervalPrice: 150,
    }),
    800
  );
});

test('Customer screens wire blue-and-white duration cards, slot validation, and extension approvals', () => {
  const detail = readRel('app/service/[id].tsx');
  assert.equal(detail.includes('durationCardsGrid'), true);
  assert.equal(detail.includes('formatReadableDuration('), true);
  assert.equal(detail.includes('computeIntervalPriceForMinutes('), true);

  const dt = readRel('app/booking/date-time.tsx');
  assert.equal(dt.includes('getCapacitySlots(\n              serviceId,\n              pincode,\n              selectedDateStr,\n              estMins') || dt.includes('getCapacitySlots('), true);
  assert.equal(dt.includes('durationMinutes'), false); // uses positional 4th/5th param to client
  const client = readRel('src/api/client.ts');
  assert.equal(client.includes('validateBeforeBooking'), true);
  assert.equal(client.includes('approveBookingExtension'), true);
  assert.equal(client.includes('rejectBookingExtension'), true);
  assert.equal(client.includes('BASE_PLUS_ADDITIONAL'), true);

  const summary = readRel('app/booking/summary.tsx');
  assert.equal(summary.includes('validateBeforeBooking('), true);
  assert.equal(summary.includes('updateItemDuration('), true);
  assert.equal(summary.includes('Adjust Service Duration'), true);

  const track = readRel('app/booking/track/[id].tsx');
  assert.equal(track.includes('Additional Time Requested'), true);
  assert.equal(track.includes('handleRespondExtension'), true);
  assert.equal(track.includes('Confirmed Duration'), true);
  assert.equal(track.includes('Expected Completion'), true);
});
