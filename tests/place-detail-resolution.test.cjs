const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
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

// The backend's autocomplete returns {placeId, displayName, address, type} with NO coordinates
// (GeoService: "Coordinates are NOT resolved during autocomplete"). The app must resolve the real
// position through /geo/place-detail on selection and must never substitute a position.
function loadService(geoApi) {
  const load = Module._load;
  const stubs = {
    'react-native': { Platform: { OS: 'android' }, Linking: {}, Alert: {} },
    'expo-location': { hasServicesEnabledAsync: async () => false },
    '@react-native-async-storage/async-storage': {},
    '../api/client': { geoApi, userApi: {} },
  };
  Module._load = function (request, ...rest) {
    return request in stubs ? stubs[request] : load.call(this, request, ...rest);
  };
  try {
    // A fresh module per call so each test gets its own geoApi stub.
    delete require.cache[require.resolve('../src/services/locationService.ts')];
    return require('../src/services/locationService.ts');
  } finally {
    Module._load = load;
  }
}

const address = { formattedAddress: 'Patrika Nagar, Hyderabad', shortAddress: 'Cyber Towers', area: 'Patrika Nagar', city: 'Hyderabad', state: 'Telangana', pincode: '' };

test('a result that already has a real position is returned as-is without a network call', async () => {
  let calls = 0;
  const { resolveLocationCoordinates } = loadService({ placeDetail: async () => { calls += 1; return null; } });
  const item = { coordinates: { latitude: 17.45, longitude: 78.38 }, address };
  assert.equal(await resolveLocationCoordinates(item), item);
  assert.equal(calls, 0);
});

test('an autocomplete result is resolved through place-detail and keeps its address', async () => {
  const seen = [];
  const { resolveLocationCoordinates } = loadService({ placeDetail: async (id) => { seen.push(id); return { lat: 17.4501, lon: 78.3802 }; } });
  const item = { coordinates: { latitude: NaN, longitude: NaN }, placeId: 'abc123', address };
  const resolved = await resolveLocationCoordinates(item);
  assert.deepEqual(seen, ['abc123']);
  assert.deepEqual(resolved.coordinates, { latitude: 17.4501, longitude: 78.3802 });
  assert.equal(resolved.address, address);
  assert.ok(Number.isNaN(item.coordinates.latitude), 'the original search result is not mutated');
});

test('no position is ever invented when it cannot be resolved', async () => {
  const noId = loadService({ placeDetail: async () => ({ lat: 1, lon: 1 }) });
  assert.equal(await noId.resolveLocationCoordinates({ coordinates: { latitude: NaN, longitude: NaN }, address }), null);

  const failed = loadService({ placeDetail: async () => null });
  assert.equal(await failed.resolveLocationCoordinates({ coordinates: { latitude: NaN, longitude: NaN }, placeId: 'x', address }), null);

  const outOfRange = loadService({ placeDetail: async () => ({ lat: 95, lon: 200 }) });
  assert.equal(await outOfRange.resolveLocationCoordinates({ coordinates: { latitude: NaN, longitude: NaN }, placeId: 'x', address }), null);
});

test('backend search results without coordinates keep their place id and are marked unresolved', async () => {
  const { searchLocations } = loadService({
    search: async () => [{ placeId: 'p1', displayName: 'Cyber Towers, Patrika Nagar, HITEC City, Hyderabad', address: { road: 'Hitech City Road', city: 'Hyderabad' } }],
  });
  const results = await searchLocations('Cyber Towers');
  assert.equal(results.length, 1);
  assert.equal(results[0].placeId, 'p1');
  assert.ok(Number.isNaN(results[0].coordinates.latitude) && Number.isNaN(results[0].coordinates.longitude));
});

test('every screen that consumes search results resolves the position before using it', () => {
  const picker = fs.readFileSync(require.resolve('../app/location/select.tsx'), 'utf8');
  const addresses = fs.readFileSync(require.resolve('../app/profile/addresses.tsx'), 'utf8');
  assert.match(picker, /await resolveLocationCoordinates\(searchItem\)/);
  assert.match(addresses, /await resolveLocationCoordinates\(searchItem\)/);
});
