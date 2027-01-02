const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('client.ts getAvailableDates never generates fake fallback dates on API error', () => {
  const src = read('src/api/client.ts');
  const start = src.indexOf('getAvailableDates:');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('getAvailableSlots:', start));
  assert.ok(!block.includes('availableSlotsCount: 9'), 'must not fabricate 9 slots on failure');
  assert.ok(!block.includes('Array.from({ length: days }'), 'must not generate fake upcoming dates');
  assert.ok(!block.includes('catch {'), 'must propagate real API errors');
});

test('client.ts holdSlot passes verified 6-digit pincode when provided', () => {
  const src = read('src/api/client.ts');
  const start = src.indexOf('holdSlot:');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('releaseHold:', start));
  assert.ok(block.includes('pincode?: string'), 'pincode must be accepted on holdSlot');
  assert.ok(block.includes("cleanPin.length === 6 ? { pincode: cleanPin } : {}"), 'must attach normalized 6-digit pincode');
});

test('client.ts getAvailableDates forwards verified 6-digit pincode query parameter', () => {
  const src = read('src/api/client.ts');
  const start = src.indexOf('getAvailableDates:');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('getAvailableSlots:', start));
  assert.ok(block.includes('pincode?: string'), 'pincode must be accepted on getAvailableDates');
  assert.ok(block.includes("params.append('pincode', cleanPin)"), 'must forward pincode to backend');
});

test('date-time.tsx has no fake fallback dates, no auto-selection, passes activePincode strictly, and shows Retry + disabled slots', () => {
  const src = read('app/booking/date-time.tsx');
  assert.ok(!src.includes('availableSlotsCount: 8'), 'must not fabricate fallback dates');
  assert.ok(!src.includes('getCapacitySlots('), 'must not use capacity slots endpoint directly');
  assert.ok(!src.includes('handleSelectSlot(firstOpen.time)'), 'must not auto-select or auto-hold first slot');
  assert.ok(!src.includes('const firstAvailable = dates.find'), 'must not auto-select first date');
  assert.ok(src.includes('activePincode'), 'must resolve and forward activePincode');
  assert.ok(src.includes('setDatesError('), 'must surface calendar API failure');
  assert.ok(src.includes('Retry'), 'must render Retry button on error');
  assert.ok(src.includes('slotCardDisabled'), 'must render unavailable slots as disabled');
  assert.ok(src.includes('bookingApi.releaseHold(holdId, lockToken)'), 'must release hold on exit');
});

test('summary.tsx separates 409 slot conflicts from PRICING_VERSION_MISMATCH and passes worker details to success', () => {
  const src = read('app/booking/summary.tsx');
  assert.ok(src.includes('isSlotUnavailableOrHoldExpired'), 'must handle 409 slot conflicts separately from pricing mismatch');
  assert.ok(src.includes('Slot No Longer Available'), 'must show clear unavailable slot alert');
  assert.ok(src.includes('workerName: booking.workerName'), 'must forward real workerName');
  assert.ok(src.includes('workerPhone: booking.workerPhone'), 'must forward real workerPhone');
  assert.ok(src.includes('bookingType: confirmedType'), 'must forward authoritative bookingType');
  assert.ok(!src.includes("const slotText = cart.selectedSlot?.time || '09:00 AM - 10:00 AM'"), 'must not invent default slot');
});

test('success.tsx shows worker name/phone, View Details, Cancel Booking, and hides Track Service for SCHEDULED bookings', () => {
  const src = read('app/booking/success.tsx');
  assert.ok(src.includes("const isScheduled = backendType === 'SCHEDULED' || (!backendType && paramType === 'SCHEDULED')"));
  assert.ok(src.includes('Assigned Partner'));
  assert.ok(src.includes('effectiveWorkerPhone'));
  assert.ok(src.includes('View Details'));
  assert.ok(src.includes('Cancel Booking'));
  assert.ok(src.includes('View My Bookings'));
  assert.ok(src.includes('bookingApi.cancelBooking('));
});

test('track/[id].tsx disables GPS and live tracking strictly for SCHEDULED bookings while preserving INSTANT', () => {
  const src = read('app/booking/track/[id].tsx');
  assert.ok(src.includes("const isScheduledBooking = booking?.bookingType === 'SCHEDULED'"));
  assert.ok(src.includes("const isInstantBooking = booking?.bookingType === 'INSTANT'"));
  assert.ok(src.includes('useCustomerLocation(isInstantBooking)'), 'customer GPS must only start for INSTANT');
  assert.ok(src.includes('!isScheduledBooking'), 'live tracking must be disabled for SCHEDULED');
  assert.ok(src.includes('if (isScheduledBooking) {'), 'must render static scheduled details card without map');
});

test('bookings.tsx and HomeRecentBookings.tsx never show Track Live for SCHEDULED bookings', () => {
  const bookings = read('app/(tabs)/bookings.tsx');
  assert.ok(bookings.includes("booking.bookingType === 'SCHEDULED' ? 'View Details' : 'Track Live'"));
  assert.ok(bookings.includes("booking.bookingType === 'SCHEDULED' ? 'View Details' : 'Track'"));
  const recent = read('src/components/home/HomeRecentBookings.tsx');
  assert.ok(recent.includes("item.bookingType === 'SCHEDULED'"));
});

test('Customer scheduled flow passes holdId/lockToken in validate, awaits releaseHold, checks expiry, and formats IST', () => {
  const client = read('src/api/client.ts');
  assert.match(client, /export interface BookingValidationRequest[\s\S]*holdId\?: string;[\s\S]*lockToken\?: string;/);

  const dt = read('app/booking/date-time.tsx');
  assert.match(dt, /await bookingApi\.releaseHold\(prevHold\.holdId, prevHold\.lockToken\)/);
  assert.match(dt, /slotTime\.split\(\/\[\\-–\]\/\)/);
  assert.match(dt, /if \(wasProceeding && !activeHoldRef\.current\?\.holdId && selectedDateStr\)/);

  const summary = read('app/booking/summary.tsx');
  assert.match(summary, /Slot Reservation Expired/);
  assert.match(summary, /holdId:\s*cart\.activeHold\.holdId/);

  const success = read('app/booking/success.tsx');
  assert.match(success, /timeZone:\s*'Asia\/Kolkata'/);
});

test('Scheduled bookings never flash GoogleMapTracker, block useLiveTracking & TrackingLifecycleManager, and fix success/HomeRecent/partner leaks', () => {
  const track = read('app/booking/track/[id].tsx');
  const loadingIdx = track.indexOf('if (!booking) {');
  const mapIdx = track.indexOf('<GoogleMapTracker');
  assert.ok(loadingIdx > 0 && loadingIdx < mapIdx, 'track/[id].tsx must render loading/error guard before GoogleMapTracker');
  assert.match(track, /isInstantBooking\s*&&\s*!isScheduledBooking/, 'trackingEnabled must require positive isInstantBooking');
  assert.match(track, /bookingType:\s*booking\?\.bookingType \?\? params\.bookingType/, 'useLiveTracking must receive bookingType');
  assert.match(track, /This scheduled appointment has been cancelled/, 'cancelled scheduled copy must not mention road tracking');

  const hook = read('src/hooks/useLiveTracking.ts');
  assert.match(hook, /bookingType\?:\s*string \| null/);
  assert.match(hook, /isScheduledBookingType\s*=\s*String\(bookingType \|\| ''\)\.trim\(\)\.toUpperCase\(\) === 'SCHEDULED'/);
  assert.match(hook, /effectiveEnabled\s*=\s*Boolean\(enabled\) && !isScheduledBookingType/);

  const tlm = read('src/services/TrackingLifecycleManager.ts');
  assert.match(tlm, /bookingType\?:\s*string/);
  assert.match(tlm, /String\(bookingType \|\| ''\)\.trim\(\)\.toUpperCase\(\) === 'SCHEDULED'/);

  const success = read('app/booking/success.tsx');
  assert.match(success, /const isInstant = !hydrating && backendType === 'INSTANT' && !isScheduled/);
  assert.match(success, /bookingApi\s*\.getBookingById\(params\.bookingId\)/, 'success.tsx must always verify bookingType from backend');
  assert.ok(!success.includes("params.bookingType || 'INSTANT'"), 'success.tsx must not default missing bookingType to INSTANT');
  assert.ok(!success.includes('if (!params.workerName || !params.bookingType)'), 'success.tsx must not skip backend fetch when nav params are present');

  const recent = read('src/components/home/HomeRecentBookings.tsx');
  assert.match(recent, /item\.status === 'CONFIRMED'/);
  assert.match(recent, /isScheduled \? 'Scheduled' : 'Active'/);

  const partnerTrack = read('app/partner/track/[bookingId].tsx');
  assert.match(partnerTrack, /!isScheduledBooking && isAssignedToCurrentUser/);
  assert.match(partnerTrack, /Live Tracking Disabled for Scheduled Bookings/);
});
