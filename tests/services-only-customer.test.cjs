const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('ExploreServicesGrid and Service Details remove hardcoded fallback UUIDs and profiles', () => {
  const explore = readRel('src/components/home/ExploreServicesGrid.tsx');
  assert.equal(explore.includes('MASTER_FALLBACK_SERVICES'), false);
  assert.equal(explore.includes('CATEGORY_IDS'), false);
  assert.equal(explore.includes('#155EEF'), true);

  const detail = readRel('app/service/[id].tsx');
  assert.equal(detail.includes('CATEGORY_PROFILES'), false);
  assert.equal(detail.includes('selectServiceForBooking'), true);
  assert.equal(detail.includes('quoteService'), true);
  assert.equal(detail.includes('BookingProgressBar'), true);
});

test('Booking checkout and API client accept Services-Only payloads without requiring subServices', () => {
  const client = readRel('src/api/client.ts');
  assert.equal(
    client.includes('Please select at least one service option before placing your booking.'),
    false,
    'client.ts should allow serviceId-only bookings resolved atomically on backend'
  );
  assert.equal(client.includes('/services/${encodeURIComponent(serviceId)}/quote'), true);
  assert.equal(client.includes('export const servicesApi'), true);

  const summary = readRel('app/booking/summary.tsx');
  assert.equal(summary.includes('let userLat = 17.4485'), false, 'Should not hardcode Hitech City lat');
  assert.equal(summary.includes('.quoteService('), true);
  assert.equal(summary.includes('BookingProgressBar'), true);

  const dt = readRel('app/booking/date-time.tsx');
  assert.equal(dt.includes('17.4485'), false, 'date-time should not hardcode Hitech City coords');
  assert.equal(dt.includes('BookingProgressBar'), true);
});

test('Legacy category route redirects straight to Service Details and Tabs show Services', () => {
  const legacy = readRel('app/category/[id].tsx');
  assert.equal(legacy.includes('<Redirect'), true);
  assert.equal(legacy.includes("pathname: '/service/[id]'"), true);

  const tabsLayout = readRel('app/(tabs)/_layout.tsx');
  assert.equal(tabsLayout.includes("title: 'Services'"), true);

  const wishlist = readRel('app/(tabs)/wishlist.tsx');
  assert.equal(wishlist.includes('/category/[id]'), false);
  assert.equal(wishlist.includes('/service/[id]'), true);
});

test('Bilingual EN and Telugu translations cover Services-Only flow', () => {
  const i18n = readRel('src/i18n/index.ts');
  assert.equal(i18n.includes("te: {"), true);
  assert.equal(i18n.includes("allServices: 'All Services'"), true);
  assert.equal(i18n.includes("allServices: 'అన్ని సేవలు'"), true);
  assert.equal(i18n.includes("proceedToDateTime:"), true);
});
