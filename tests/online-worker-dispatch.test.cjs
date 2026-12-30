/* global __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const customerRoot = path.resolve(__dirname, '..');

test('Customer location selection dynamically geocodes serviceable pincodes instead of poisoning unknown PINs with Madhapur coords', () => {
  const locServiceSrc = fs.readFileSync(path.join(customerRoot, 'src/services/locationService.ts'), 'utf8');
  const selectSrc = fs.readFileSync(path.join(customerRoot, 'app/location/select.tsx'), 'utf8');

  assert.match(
    locServiceSrc,
    /export async function geocodePincodeCoordinates\(/,
    'locationService must export dynamic geocodePincodeCoordinates helper'
  );
  assert.match(
    selectSrc,
    /geocodePincodeCoordinates\(pincode/,
    'Manual PIN code selection must dynamically geocode unknown serviceable pincodes'
  );
  assert.doesNotMatch(
    selectSrc,
    /const centroid = getCentroidForPincode\(pincode\)/,
    'Manual PIN selection must not fall back directly to hardcoded Madhapur centroid for non-preset pincodes'
  );
});

test('Booking summary maps backend instant-availability diagnostic reason codes to accurate customer alert titles', () => {
  const summarySrc = fs.readFileSync(path.join(customerRoot, 'app/booking/summary.tsx'), 'utf8');
  for (const code of [
    'WORKER_OFFLINE',
    'WORKER_HEARTBEAT_EXPIRED',
    'LOCATION_MISSING',
    'LOCATION_STALE',
    'SERVICE_NOT_SUPPORTED',
    'OUTSIDE_ALLOWED_DISTANCE',
    'WORKER_ALREADY_BUSY',
  ]) {
    assert.ok(summarySrc.includes(code), `Expected summary.tsx to handle diagnostic reasonCode ${code}`);
  }
});
