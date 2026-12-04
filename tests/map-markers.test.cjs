const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};

const {
  shouldShowCustomerGpsDot,
  customerGpsAccuracyRadius,
  resolvePartnerBearing,
  shouldFollowWorker,
  CUSTOMER_GPS_MIN_SEPARATION_M,
} = require('../src/services/mapMarkers.ts');

const DEST = { latitude: 17.45, longitude: 78.38 };
// ~0.001 deg of latitude is ~111 m
const near = { latitude: 17.4502, longitude: 78.38 }; // ~22 m
const far = { latitude: 17.46, longitude: 78.38 }; // ~1.1 km

test('the customer phone dot is hidden at the service address while tracking, shown when the customer is elsewhere', () => {
  assert.equal(shouldShowCustomerGpsDot('tracking', near, DEST), false);
  assert.equal(shouldShowCustomerGpsDot('tracking', far, DEST), true);
  assert.ok(CUSTOMER_GPS_MIN_SEPARATION_M >= 100);
  // no usable fix, no dot
  assert.equal(shouldShowCustomerGpsDot('tracking', null, DEST), false);
  assert.equal(shouldShowCustomerGpsDot('tracking', { latitude: NaN, longitude: 78 }, DEST), false);
  // without a destination to compare with, or outside tracking, a valid fix is shown
  assert.equal(shouldShowCustomerGpsDot('tracking', far, null), true);
  assert.equal(shouldShowCustomerGpsDot('picker', near, DEST), true);
});

test('the oversized accuracy circle is gone: none while tracking, none for noisy fixes, real accuracy otherwise', () => {
  assert.equal(customerGpsAccuracyRadius('tracking', 10), null);
  assert.equal(customerGpsAccuracyRadius('picker', 400), null);
  assert.equal(customerGpsAccuracyRadius('picker', undefined), null);
  assert.equal(customerGpsAccuracyRadius('picker', 0), null);
  assert.equal(customerGpsAccuracyRadius('picker', 25), 25);
  assert.equal(customerGpsAccuracyRadius('picker', 3), 8); // never a speck smaller than the dot
});

test('marker heading: a moving device heading is used; a stationary or unknown heading never spins or snaps the marker', () => {
  const prev = { lat: 17.45, lng: 78.38, bearing: 123 };
  const moved = { lat: 17.4501, lng: 78.38 }; // ~11 m north
  // genuine heading while moving
  assert.equal(resolvePartnerBearing({ heading: 90, speedMps: 8, previous: prev, next: moved }), 90);
  // Android reports -1 / 0 when stationary: hold the last bearing instead of snapping to north
  assert.equal(resolvePartnerBearing({ heading: 0, speedMps: 0, previous: prev, next: prev }), 123);
  assert.equal(resolvePartnerBearing({ heading: -1, speedMps: 0.2, previous: prev, next: moved }), 123);
  // unknown heading but real movement: derived from the movement (north ~ 0)
  const derived = resolvePartnerBearing({ heading: undefined, speedMps: undefined, previous: prev, next: moved });
  assert.ok(derived < 1 || derived > 359, `derived ${derived}`);
  // unknown heading and only GPS noise (1 m): hold
  assert.equal(
    resolvePartnerBearing({ heading: undefined, speedMps: undefined, previous: prev, next: { lat: 17.450009, lng: 78.38 } }),
    123,
  );
  // first fix ever
  assert.equal(resolvePartnerBearing({ heading: undefined, speedMps: undefined, previous: null, next: moved }), 0);
  // out-of-range heading values are not trusted
  assert.equal(resolvePartnerBearing({ heading: 400, speedMps: 5, previous: prev, next: prev }), 123);
});

test('follow mode re-centres rarely and only after real movement (no camera animation per GPS tick)', () => {
  const w = { latitude: 17.45, longitude: 78.38 };
  assert.equal(shouldFollowWorker({ last: null, worker: w, now: 1000 }), true);
  const last = { lat: 17.45, lng: 78.38, at: 1000 };
  // 1 s later, even though far away: too soon
  assert.equal(shouldFollowWorker({ last, worker: { latitude: 17.46, longitude: 78.38 }, now: 2000 }), false);
  // 3 s later but only ~1 m: not worth moving the camera
  assert.equal(shouldFollowWorker({ last, worker: { latitude: 17.450009, longitude: 78.38 }, now: 4000 }), false);
  // 3 s later and ~55 m: follow
  assert.equal(shouldFollowWorker({ last, worker: { latitude: 17.4505, longitude: 78.38 }, now: 4000 }), true);
  assert.equal(shouldFollowWorker({ last: null, worker: { latitude: NaN, longitude: 1 }, now: 1 }), false);
});
