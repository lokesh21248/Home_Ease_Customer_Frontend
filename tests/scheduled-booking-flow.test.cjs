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

test('client.ts holdSlot does not require pincode', () => {
  const src = read('src/api/client.ts');
  const start = src.indexOf('holdSlot:');
  assert.ok(start > 0);
  const block = src.slice(start, src.indexOf('releaseHold:', start));
  assert.ok(block.includes('pincode?: string'), 'pincode must be optional on holdSlot');
  assert.ok(block.includes("cleanPin.length === 6 ? { pincode: cleanPin } : {}"), 'must omit pincode when not provided');
});

test('date-time.tsx has no fake fallback dates, no auto-selection, no capacity pincode bypass, and shows Retry + disabled slots', () => {
  const src = read('app/booking/date-time.tsx');
  assert.ok(!src.includes('availableSlotsCount: 8'), 'must not fabricate fallback dates');
  assert.ok(!src.includes('getCapacitySlots('), 'must not use pincode-dependent capacity slots endpoint');
  assert.ok(!src.includes('handleSelectSlot(firstOpen.time)'), 'must not auto-select or auto-hold first slot');
  assert.ok(!src.includes('const firstAvailable = dates.find'), 'must not auto-select first date');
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

test('success.tsx shows worker name/phone and hides tracking buttons for SCHEDULED bookings', () => {
  const src = read('app/booking/success.tsx');
  assert.ok(src.includes("const isScheduled = effectiveType === 'SCHEDULED'"));
  assert.ok(src.includes('Assigned Partner'));
  assert.ok(src.includes('effectiveWorkerPhone'));
  assert.ok(src.includes('View My Bookings'));
});

test('track/[id].tsx disables GPS and live tracking strictly for SCHEDULED bookings while preserving INSTANT', () => {
  const src = read('app/booking/track/[id].tsx');
  assert.ok(src.includes("const isScheduledBooking = booking?.bookingType === 'SCHEDULED'"));
  assert.ok(src.includes("const isInstantBooking = booking?.bookingType === 'INSTANT'"));
  assert.ok(src.includes('useCustomerLocation(isInstantBooking)'), 'customer GPS must only start for INSTANT');
  assert.ok(src.includes('!isScheduledBooking'), 'live tracking must be disabled for SCHEDULED');
  assert.ok(src.includes('if (isScheduledBooking) {'), 'must render static scheduled details card without map');
});

test('bookings.tsx and HomeRecentBookings.tsx never show Track Live for SCHEDULED bookings and prevent duplicate route pushes', () => {
  const bookings = read('app/(tabs)/bookings.tsx');
  assert.ok(bookings.includes("booking.bookingType === 'SCHEDULED' ? 'View Details' : 'Track Live'"));
  assert.ok(bookings.includes("booking.bookingType === 'SCHEDULED' ? 'View Details' : 'Track'"));
  assert.ok(bookings.includes('openBookingDetails'), 'must debounce booking detail navigation to prevent duplicate screens');
  const stopPropCount = (bookings.match(/e\.stopPropagation\(\)/g) || []).length;
  assert.ok(stopPropCount >= 6, 'all nested booking card action buttons must stop event propagation');
  const recent = read('src/components/home/HomeRecentBookings.tsx');
  assert.ok(recent.includes("item.bookingType === 'SCHEDULED'"));
});

test('no dangerous bookingType ?? INSTANT fallback and tracking layer itself rejects SCHEDULED/unknown types', () => {
  const success = read('app/booking/success.tsx');
  assert.ok(!success.includes("params.bookingType || 'INSTANT'"), 'success.tsx must not fall back to INSTANT');
  assert.ok(success.includes("const isInstant = effectiveType === 'INSTANT'"));

  const summary = read('app/booking/summary.tsx');
  assert.ok(!summary.includes("cart.bookingType || 'INSTANT'"), 'summary.tsx must not fall back to INSTANT');

  const hook = read('src/hooks/useLiveTracking.ts');
  assert.ok(hook.includes("const isExplicitlyInstant = String(bookingType || '').trim().toUpperCase() === 'INSTANT'"));
  assert.ok(hook.includes('allowWebSocket && Boolean(bookingId) && isExplicitlyInstant && !isFinalStatus(status)'));

  const mgr = read('src/services/TrackingLifecycleManager.ts');
  assert.ok(mgr.includes("if (normalizedType !== 'INSTANT')"));

  const track = read('app/booking/track/[id].tsx');
  assert.ok(track.includes('if (!booking) {'), 'must render loading state before authoritative booking loads');
  assert.ok(track.includes('cancelInFlightRef'), 'must guard against duplicate cancellation API calls');
  assert.ok(track.includes('bookingType: booking?.bookingType'), 'must pass bookingType explicitly to useLiveTracking');
});
