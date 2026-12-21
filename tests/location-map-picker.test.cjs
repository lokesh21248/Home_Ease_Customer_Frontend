const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('Home header location press navigates directly to /location/select map screen', () => {
  const home = readRel('src/components/home/HomeScreen.tsx');
  const hero = readRel('src/components/home/HomeHeroSection.tsx');
  assert.equal(home.includes("router.push('/location/select')"), true);
  assert.equal(hero.includes("router.push('/location/select')"), true);
});

test('Location selection screen renders interactive map picker layout and AWS backend serviceability checks', () => {
  const select = readRel('app/location/select.tsx');
  assert.equal(select.includes('mode="picker"'), true);
  assert.equal(select.includes('centerPinLabel="Deliver here"'), true);
  assert.equal(select.includes('Search street, area, or landmark...'), true);
  assert.equal(select.includes('Delivering to '), true);
  assert.equal(select.includes('Current Location'), true);
  assert.equal(select.includes('Select Delivery Location'), true);
  assert.equal(select.includes('Serviceable Area'), true);
  assert.equal(select.includes('Flat / House No. / Landmark (Optional)'), true);
  assert.equal(select.includes('Confirm Location'), true);
  assert.equal(select.includes('Proceed to choose delivery slot'), true);
  assert.equal(select.includes('bookingApi.checkServiceability'), true);
  assert.equal(select.includes('await resolveLocationCoordinates(searchItem)'), true);
});

test('DeliveryCenterPin renders red house teardrop pin and target crosshair bullseye', () => {
  const pin = readRel('src/components/map/DeliveryCenterPin.tsx');
  assert.equal(pin.includes("label = 'Deliver here'"), true);
  assert.equal(pin.includes('#EF4444'), true);
  assert.equal(pin.includes('<Ellipse'), true);
});

test('Google Maps API key helper is wired into app.config.ts, locationService, and GoogleMapView.web without hardcoding secrets', () => {
  const appCfg = readRel('app.config.ts');
  assert.equal(appCfg.includes('googleMapsApiKey'), true);
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(appCfg), false);

  const gmapsHelper = readRel('src/config/googleMaps.ts');
  assert.equal(gmapsHelper.includes('EXPO_PUBLIC_GOOGLE_MAPS_API_KEY'), true);
  assert.equal(gmapsHelper.includes('loadGoogleMapsWebSdk'), true);
  assert.equal(/AIza[0-9A-Za-z_-]{20,}/.test(gmapsHelper), false);

  const webMap = readRel('src/components/map/GoogleMapView.web.tsx');
  assert.equal(webMap.includes('loadGoogleMapsWebSdk'), true);
  assert.equal(webMap.includes('MINIMAL_LIGHT_MAP_STYLE'), true);

  const select = readRel('app/location/select.tsx');
  assert.equal(/style=\{\(\s*\{\s*pressed/.test(select), false);
});
