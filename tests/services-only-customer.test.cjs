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
  assert.equal(i18n.includes("addToCart:"), true);
});

test('Customer supports direct Add-to-Cart without fake images, fake reviews, or Hitech City coordinate fallbacks', () => {
  const cartCtx = readRel('src/context/CartContext.tsx');
  assert.equal(cartCtx.includes('addServiceToCart'), true);
  assert.equal(cartCtx.includes('removeServiceFromCart'), true);

  const detail = readRel('app/service/[id].tsx');
  assert.equal(detail.includes('handleToggleAddToCart'), true);
  assert.equal(detail.includes('addServiceToCart'), true);

  const summary = readRel('app/booking/summary.tsx');
  assert.equal(summary.includes('cartApi.checkout'), true);
  assert.equal(summary.includes('removeServiceFromCart'), true);

  const bookings = readRel('app/(tabs)/bookings.tsx');
  assert.equal(bookings.includes('unsplash.com'), false);

  const wishlist = readRel('app/(tabs)/wishlist.tsx');
  assert.equal(wishlist.includes('4.8 (120+ reviews)'), false);
  assert.equal(wishlist.includes('servicesApi.getServices()'), true);

  const track = readRel('app/booking/track/[id].tsx');
  assert.equal(track.includes('17.4485'), false);
  assert.equal(track.includes('78.3748'), false);
});

test('Customer app supports pincode filtering, hourly intervals, STARTING_FROM gate, 409 reconfirmation, and STOMP sync', () => {
  const home = readRel('src/components/home/HomeScreen.tsx');
  assert.equal(home.includes('useServices(activePincode)'), true);

  const client = readRel('src/api/client.ts');
  assert.equal(client.includes('expectedPricingVersion'), true);
  assert.equal(client.includes('requestedDurationMinutes'), true);
  assert.equal(client.includes('quoteConfirmed'), true);
  assert.equal(client.includes('/services${suffix}'), true);

  const detail = readRel('app/service/[id].tsx');
  assert.equal(detail.includes('intervalDurationOptions'), true);
  assert.equal(detail.includes('requireConfirmedQuote'), true);

  const summary = readRel('app/booking/summary.tsx');
  assert.equal(summary.includes('PRICING_VERSION_MISMATCH'), true);
  assert.equal(summary.includes('expectedPricingVersion'), true);
  assert.equal(summary.includes('quoteConfirmed'), true);

  const dt = readRel('app/booking/date-time.tsx');
  assert.equal(dt.includes('supportsInstant'), true);
  assert.equal(dt.includes('supportsScheduled'), true);
  assert.equal(dt.includes('advanceBookingDays'), true);

  const syncHook = readRel('src/hooks/useServiceCatalogSync.ts');
  assert.equal(syncHook.includes('/topic/services/updates'), true);
  assert.equal(syncHook.includes('TRACKING_WS_URL'), true);
  assert.equal(syncHook.includes('getAuthHeaders'), true);
  assert.equal(syncHook.includes('syncCatalogServiceUpdate') || syncHook.includes('syncRef.current'), true);
  assert.equal(syncHook.includes('/ws-tracking/websocket'), false);
});

test('Customer checkout prevents button lock, aligns pre-tax quote copy, and syncs multi-service cart checkout', () => {
  const client = readRel('src/api/client.ts');
  assert.equal(client.includes('servicePricingVersions?: Record<string, number>'), true);

  const layout = readRel('app/_layout.tsx');
  const cartProviderIdx = layout.indexOf('<CartProvider>');
  const syncBridgeIdx = layout.indexOf('<CatalogSyncBridge />');
  assert.equal(cartProviderIdx >= 0 && syncBridgeIdx > cartProviderIdx, true, 'CatalogSyncBridge must be inside CartProvider');

  const summary = readRel('app/booking/summary.tsx');
  assert.equal(summary.includes('if (needsQuoteConfirm && !quoteConfirmed)'), true);
  assert.equal(summary.includes('finally {\n      isSubmittingRef.current = false;\n      setBookingLoading(false);') || summary.includes('finally {\r\n      isSubmittingRef.current = false;\r\n      setBookingLoading(false);'), true);
  assert.equal(summary.includes('disabled={!quoteConfirmed}'), false, 'Checkout button must never stay disabled on STARTING_FROM');
  assert.equal(summary.includes('servicePricingVersions:'), true);
  assert.equal(summary.includes('singleItemConfirmedUnitQuote'), true);
  assert.equal(summary.includes('cartConfirmedSubtotalQuote'), true);
  assert.equal(summary.includes('cart.catalogSyncSeq'), true);

  const appConfig = readRel('app.config.ts');
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(appConfig), false, 'app.config.ts must not contain hardcoded Google Maps API keys');
});

test('Confirmation keeps the live estimate, editable contact and price without the step tracker', () => {
  const summary = readRel('app/booking/summary.tsx');
  assert.doesNotMatch(summary, /BookingProgressBar/);
  assert.match(summary, /~\{cart\.estimatedArrivalMinutes\} min/);
  assert.match(summary, /guestPhone\.slice\(-4\)/);
  assert.match(summary, /serverQuote\?\.totalPayable \?\? cart\.total/);
});
