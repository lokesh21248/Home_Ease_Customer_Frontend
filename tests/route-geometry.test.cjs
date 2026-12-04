const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};

const { decodePolyline, decodePolylineStrict, toGeoJsonCoordinates } = require('../src/services/coordinates.ts');
const { projectOntoRoute, computeRemaining, collectBoundsPoints, sliceRemainingRoute, remainingRoadPolyline } = require('../src/services/routeGeometry.ts');
const {
  ROUTE_POLICY,
  decideRouteFetch,
  initialRoutePolicyState,
  nextOffRouteStrikes,
  backoffMs,
  classifyRouteFailure,
} = require('../src/services/routePolicy.ts');

// ~111.32 km per degree of longitude at the equator; at 17.5N it is 111.32*cos(17.5deg) km.
const M_PER_DEG_LAT = 111_195;
const approx = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ''} expected ~${expected} (+/-${tol}) but got ${actual}`);

// A straight 2 km east-west road at 17.5N: 3 points, ~1 km apart.
const LAT = 17.5;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180);
const dLng = 1000 / M_PER_DEG_LNG;
const ROAD = [
  { latitude: LAT, longitude: 78.5 },
  { latitude: LAT, longitude: 78.5 + dLng },
  { latitude: LAT, longitude: 78.5 + 2 * dLng },
];

// ───────────────────────── polyline decoding ─────────────────────────

test('decodes the polyline documented by Google in (latitude, longitude) order', () => {
  const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.deepEqual(pts, [
    { latitude: 38.5, longitude: -120.2 },
    { latitude: 40.7, longitude: -120.95 },
    { latitude: 43.252, longitude: -126.453 },
  ]);
});

test('strict decoder rejects malformed input instead of returning a partial or duplicated line', () => {
  const good = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  assert.ok(decodePolylineStrict(good));
  assert.equal(decodePolylineStrict(good.slice(0, -3)), null, 'truncated varint');
  assert.equal(decodePolylineStrict('_p~iF'), null, 'latitude without longitude');
  assert.equal(decodePolylineStrict('_p~iF~ps|U '), null, 'illegal character');
  assert.equal(decodePolylineStrict(''), null);
  assert.equal(decodePolylineStrict(undefined), null);
  assert.equal(decodePolylineStrict(42), null);
  assert.deepEqual(decodePolyline('not a polyline!'), []);
});

test('decoded Indian coordinates keep lat ~17 and lng ~78 (no latitude/longitude swap)', () => {
  // Encoded from (17.4485, 78.3748) -> (17.4585, 78.3848)
  const pts = decodePolyline('c|niBoqj}Mo}@o}@');
  assert.equal(pts.length, 2);
  approx(pts[0].latitude, 17.4485, 1e-9, 'p0 lat');
  approx(pts[0].longitude, 78.3748, 1e-9, 'p0 lng');
  approx(pts[1].latitude, 17.4585, 1e-9, 'p1 lat');
  approx(pts[1].longitude, 78.3848, 1e-9, 'p1 lng');
});

test('tracking-route [lat, lng] pairs convert to GeoJSON [lng, lat] without guessing', () => {
  assert.deepEqual(toGeoJsonCoordinates([[17.4485, 78.3748], [17.4585, 78.3848]]), [
    [78.3748, 17.4485],
    [78.3848, 17.4585],
  ]);
  assert.equal(toGeoJsonCoordinates([[91, 78.4], [17.5, 78.5]]), null, '91 is not a latitude');
  assert.equal(toGeoJsonCoordinates([[17.4, 78.4]]), null);
});

// ───────────────────────── route geometry ─────────────────────────

test('a point on the road projects with ~0 offset and the right distance remaining', () => {
  const mid = { latitude: LAT, longitude: 78.5 + dLng }; // exactly 1 km along a 2 km road
  const p = projectOntoRoute(mid, ROAD);
  approx(p.totalMeters, 2000, 5, 'total');
  approx(p.alongMeters, 1000, 5, 'along');
  approx(p.remainingMeters, 1000, 5, 'remaining');
  assert.ok(p.distanceFromRouteMeters < 1);
});

test('a point beside the road reports its perpendicular distance', () => {
  const beside = { latitude: LAT + 100 / M_PER_DEG_LAT, longitude: 78.5 + 0.5 * dLng }; // 100 m north of 500 m mark
  const p = projectOntoRoute(beside, ROAD);
  approx(p.distanceFromRouteMeters, 100, 2, 'offset');
  approx(p.alongMeters, 500, 5, 'along');
});

test('points before the start and beyond the end clamp to the route ends', () => {
  const before = projectOntoRoute({ latitude: LAT, longitude: 78.5 - 0.01 }, ROAD);
  assert.equal(Math.round(before.alongMeters), 0);
  const beyond = projectOntoRoute({ latitude: LAT, longitude: 78.5 + 3 * dLng }, ROAD);
  assert.equal(Math.round(beyond.remainingMeters), 0);
  assert.ok(beyond.distanceFromRouteMeters > 900);
});

test('projection needs at least two points', () => {
  assert.equal(projectOntoRoute({ latitude: LAT, longitude: 78.5 }, []), null);
  assert.equal(projectOntoRoute({ latitude: LAT, longitude: 78.5 }, [ROAD[0]]), null);
});

test('remaining distance and time shrink proportionally from the provider totals', () => {
  const route = { polyline: ROAD, distanceMeters: 2400, durationSeconds: 600 }; // provider data
  const quarterWay = { latitude: LAT, longitude: 78.5 + 0.5 * dLng }; // 500 m of 2000 m done -> 75% left
  const r = computeRemaining(route, quarterWay);
  assert.equal(r.status, 'ON_ROUTE');
  approx(r.remainingMeters, 1800, 12, 'remaining metres');
  approx(r.remainingSeconds, 450, 4, 'remaining seconds');
});

test('worker on the road at the destination has ~nothing left', () => {
  const route = { polyline: ROAD, distanceMeters: 2000, durationSeconds: 300 };
  const r = computeRemaining(route, ROAD[2]);
  assert.equal(r.status, 'ON_ROUTE');
  assert.ok(r.remainingMeters <= 2 && r.remainingSeconds <= 1);
});

test('no number is produced for a worker off the road, or without a route/worker', () => {
  const route = { polyline: ROAD, distanceMeters: 2000, durationSeconds: 300 };
  const off = computeRemaining(route, { latitude: LAT + 200 / M_PER_DEG_LAT, longitude: 78.5 + dLng });
  assert.equal(off.status, 'OFF_ROUTE');
  assert.equal(off.remainingMeters, undefined);
  assert.equal(computeRemaining(null, ROAD[0]).status, 'UNAVAILABLE');
  assert.equal(computeRemaining(route, null).status, 'UNAVAILABLE');
  assert.equal(computeRemaining({ ...route, distanceMeters: NaN }, ROAD[0]).status, 'UNAVAILABLE');
});

test('viewport bounds include worker, destination and every route vertex', () => {
  const w = { latitude: 17.46, longitude: 78.51 };
  const d = { latitude: 17.5, longitude: 78.54 };
  assert.equal(collectBoundsPoints(w, d, ROAD).length, 5);
  assert.equal(collectBoundsPoints(null, d, []).length, 1);
});


test('remaining displayed road begins at the projected worker and follows real vertices to home', () => {
  const worker = { latitude: LAT, longitude: 78.5 + 0.5 * dLng };
  const remaining = remainingRoadPolyline(ROAD, worker);
  assert.equal(remaining.length, 3, 'on-road projection + both remaining road vertices');
  approx(remaining[0].latitude, worker.latitude, 1e-9);
  approx(remaining[0].longitude, worker.longitude, 1e-9);
  assert.deepEqual(remaining.slice(1), ROAD.slice(1));
  assert.deepEqual(remaining.at(-1), ROAD.at(-1), 'must still end at the saved destination');
  assert.deepEqual(ROAD[0], {latitude: LAT, longitude: 78.5}, 'original Google route must not be mutated');
});

test('remaining road removes the already travelled segment at an exact route vertex', () => {
  assert.deepEqual(remainingRoadPolyline(ROAD, ROAD[1]), ROAD.slice(1));
});

test('remaining road never pretends an off-route worker is on the current road', () => {
  const offRouteWorker = { latitude: LAT + 100 / M_PER_DEG_LAT, longitude: ROAD[1].longitude };
  assert.deepEqual(remainingRoadPolyline(ROAD, offRouteWorker), ROAD);
  assert.deepEqual(remainingRoadPolyline(ROAD, null), ROAD);
});

test('remaining road disappears only when the worker reaches the end of the route', () => {
  assert.deepEqual(remainingRoadPolyline(ROAD, ROAD[2]), []);
});

// ───────────────────────── route shortening (EatClub style) ─────────────────────────

test('sliceRemainingRoute removes travelled segment and starts from projected worker point', () => {
  // Road has 3 vertices: 0m, 1000m, 2000m. Worker is at 1500m (halfway between 1000m and 2000m)
  const workerPos = { latitude: LAT, longitude: 78.5 + 1.5 * dLng };
  const sliced = sliceRemainingRoute(ROAD, workerPos, 1);
  assert.ok(sliced.progress);
  assert.equal(sliced.progress.segmentIndex, 1);
  assert.ok(sliced.remainingPolyline.length >= 2);
  // First point of remaining polyline is near worker's projection (1500m)
  approx(sliced.remainingPolyline[0].latitude, LAT, 1e-4);
  approx(sliced.remainingPolyline[0].longitude, 78.5 + 1.5 * dLng, 1e-4);
  // Last point is the destination (2000m)
  approx(sliced.remainingPolyline[sliced.remainingPolyline.length - 1].longitude, ROAD[2].longitude, 1e-9);
});

test('sliceRemainingRoute keeps fixed destination at the end', () => {
  const workerPos = { latitude: LAT, longitude: 78.5 + 0.2 * dLng };
  const sliced = sliceRemainingRoute(ROAD, workerPos, 0);
  assert.equal(
    sliced.remainingPolyline[sliced.remainingPolyline.length - 1].longitude,
    ROAD[ROAD.length - 1].longitude,
  );
});

test('sliceRemainingRoute avoids premature segment jumps on looped or self-crossing routes', () => {
  // A figure-8 or looped road where vertex 0 and vertex 4 are close in space
  const LOOP_ROAD = [
    { latitude: 17.500, longitude: 78.500 }, // seg 0
    { latitude: 17.505, longitude: 78.500 }, // seg 1
    { latitude: 17.505, longitude: 78.505 }, // seg 2
    { latitude: 17.500, longitude: 78.505 }, // seg 3
    { latitude: 17.500, longitude: 78.501 }, // seg 4 (crosses near seg 0)
    { latitude: 17.495, longitude: 78.501 }, // seg 5 (destination)
  ];
  // Worker is on segment 0
  const workerAtStart = { latitude: 17.501, longitude: 78.500 };
  const sliced = sliceRemainingRoute(LOOP_ROAD, workerAtStart, 0);
  // Must choose segment 0, NOT segment 4
  assert.equal(sliced.progress.segmentIndex, 0);
});

test('blue Google route shortens while preserving the real remaining road vertices', () => {
  const worker = { latitude: LAT, longitude: 78.5 + 0.5 * dLng };
  const route = remainingRoadPolyline(ROAD, worker);
  assert.equal(route.length, 3);
  approx(route[0].longitude, worker.longitude, 1e-9);
  assert.deepEqual(route.slice(1), ROAD.slice(1));
  assert.deepEqual(route.at(-1), ROAD.at(-1));
});

test('route progress at a known vertex removes travelled segments', () => {
  assert.deepEqual(remainingRoadPolyline(ROAD, ROAD[1]), ROAD.slice(1));
});

test('off-route GPS cannot invent a shortcut to the saved home destination', () => {
  const off = { latitude: LAT + 100 / M_PER_DEG_LAT, longitude: ROAD[1].longitude };
  assert.deepEqual(remainingRoadPolyline(ROAD, off), ROAD);
  assert.deepEqual(remainingRoadPolyline(ROAD, null), ROAD);
});

test('displayed road is empty at actual route end', () => {
  assert.deepEqual(remainingRoadPolyline(ROAD, ROAD[2]), []);
});

// ───────────────────────── route refresh policy (cost control) ─────────────────────────

const T0 = 1_000_000;
const withState = (over) => ({ ...initialRoutePolicyState(), ...over });

test('first route is requested immediately, as INITIAL', () => {
  assert.deepEqual(decideRouteFetch(initialRoutePolicyState(), T0), { fetch: true, reason: 'INITIAL' });
});

test('never requests while one is in flight or after a fatal answer', () => {
  assert.equal(decideRouteFetch(withState({ inFlight: true }), T0).fetch, false);
  assert.equal(decideRouteFetch(withState({ fatal: true }), T0).fetch, false);
});

test('GPS ticks every 5 s do NOT trigger route requests', () => {
  const s = withState({ hasRoute: true, lastAttemptAt: T0, lastSuccessAt: T0 });
  let fetches = 0;
  for (let tick = 1; tick <= 8; tick++) {
    // 8 ticks = 40 s, all inside the 45 s periodic window
    if (decideRouteFetch(s, T0 + tick * 5_000).fetch) fetches++;
  }
  assert.equal(fetches, 0);
});

test('periodic refresh fires once the 45 s window has elapsed, not before', () => {
  const s = withState({ hasRoute: true, lastAttemptAt: T0, lastSuccessAt: T0 });
  assert.equal(decideRouteFetch(s, T0 + 44_999).fetch, false);
  assert.deepEqual(decideRouteFetch(s, T0 + 45_000), { fetch: true, reason: 'PERIODIC' });
});

test('off-route needs two consecutive strikes and respects the minimum gap', () => {
  const base = { hasRoute: true, lastAttemptAt: T0, lastSuccessAt: T0 };
  assert.equal(decideRouteFetch(withState({ ...base, offRouteStrikes: 1 }), T0 + 10_000).fetch, false, 'one spike is not enough');
  const two = withState({ ...base, offRouteStrikes: 2 });
  assert.equal(decideRouteFetch(two, T0 + 5_000).fetch, false, 'inside the 8 s floor');
  assert.deepEqual(decideRouteFetch(two, T0 + 9_000), { fetch: true, reason: 'OFF_ROUTE' });
});

test('retry-after and failure backoff are honoured; attempts are never closer than 3 s', () => {
  const waiting = withState({ retryNotBefore: T0 + 20_000 });
  const d = decideRouteFetch(waiting, T0 + 5_000);
  assert.equal(d.fetch, false);
  assert.equal(d.nextCheckMs, 15_000);
  assert.equal(decideRouteFetch(waiting, T0 + 20_000).fetch, true);

  const justTried = withState({ lastAttemptAt: T0 });
  assert.equal(decideRouteFetch(justTried, T0 + 1_000).fetch, false);
  assert.equal(decideRouteFetch(justTried, T0 + 3_000).fetch, true);
});

test('off-route strikes count consecutive fixes only', () => {
  assert.equal(nextOffRouteStrikes(0, ROUTE_POLICY.OFF_ROUTE_METERS + 1), 1);
  assert.equal(nextOffRouteStrikes(1, ROUTE_POLICY.OFF_ROUTE_METERS + 50), 2);
  assert.equal(nextOffRouteStrikes(1, 10), 0, 'a good fix resets the counter');
  assert.equal(nextOffRouteStrikes(1, ROUTE_POLICY.OFF_ROUTE_METERS), 0, 'exactly at the threshold is on-route');
});

test('backoff grows exponentially, is capped, and never undercuts Retry-After', () => {
  assert.equal(backoffMs(1), 5_000);
  assert.equal(backoffMs(2), 10_000);
  assert.equal(backoffMs(3), 20_000);
  assert.equal(backoffMs(10), 60_000);
  assert.equal(backoffMs(1, 45), 45_000);
  assert.equal(backoffMs(4, 5), 40_000, 'exponential wins when larger than the hint');
});

// ───────────────────────── failure classification ─────────────────────────

test('non-retryable server answers stop further requests; transient ones keep retrying', () => {
  for (const code of ['NOT_BOOKING_PARTICIPANT', 'JWT_REQUIRED', 'TRACKING_NOT_ACTIVE', 'DESTINATION_UNAVAILABLE', 'WORKER_NOT_ASSIGNED', 'BOOKING_NOT_FOUND']) {
    const f = classifyRouteFailure({ code });
    assert.equal(f.fatal, true, code);
    assert.equal(f.retryable, false, code);
  }
  for (const code of ['WORKER_LOCATION_UNAVAILABLE', 'WORKER_LOCATION_STALE', 'ROUTING_PROVIDER_ERROR', 'ROUTING_TIMEOUT', 'ROUTING_RATE_LIMITED']) {
    const f = classifyRouteFailure({ code });
    assert.equal(f.fatal, false, code);
    assert.equal(f.retryable, true, code);
  }
  assert.equal(classifyRouteFailure({ code: 'ROUTING_NOT_CONFIGURED' }).slowRetry, true);
  assert.equal(classifyRouteFailure({ code: 'NO_ROUTE_FOUND' }).slowRetry, true);
});

test('failures without a server code are still classified and always carry a user-safe message', () => {
  assert.equal(classifyRouteFailure({ network: true }).code, 'NETWORK_ERROR');
  assert.equal(classifyRouteFailure({ status: 502 }).code, 'HTTP_502');
  assert.equal(classifyRouteFailure({}).code, 'UNKNOWN');
  for (const f of [classifyRouteFailure({ network: true }), classifyRouteFailure({ status: 500 }), classifyRouteFailure({ code: 'WEIRD' })]) {
    assert.ok(f.message.length > 10);
    assert.equal(f.retryable, true);
  }
});

test('camera re-frames only when the worker, destination or road leaves the visible map', () => {
  const { anyOutsideRegion } = require('../src/services/routeGeometry.ts');
  const region = { latitude: 10, longitude: 20, latitudeDelta: 0.02, longitudeDelta: 0.02 };
  // Near the edges, as right after fitting the route: still inside, so no camera movement.
  assert.equal(anyOutsideRegion([{ latitude: 10.009, longitude: 20 }, { latitude: 9.991, longitude: 20.009 }], region), false);
  assert.equal(anyOutsideRegion([{ latitude: 10, longitude: 20 }, { latitude: 10.011, longitude: 20 }], region), true);
  assert.equal(anyOutsideRegion([{ latitude: 10, longitude: 19.985 }], region), true);
});

test('a missing or paused partner GPS always explains why there is no live road line', () => {
  const { gpsRouteNotice, classifyRouteFailure } = require('../src/services/routePolicy.ts');
  assert.equal(gpsRouteNotice({ status: 'ON_THE_WAY', hasPartnerLocation: true, isGpsStale: false }), null);
  assert.match(gpsRouteNotice({ status: 'ON_THE_WAY', hasPartnerLocation: false, isGpsStale: false }), /Waiting for your partner/);
  assert.match(gpsRouteNotice({ status: 'ACCEPTED', hasPartnerLocation: false, isGpsStale: false }), /hasn't started the trip/);
  assert.match(gpsRouteNotice({ status: 'ON_THE_WAY', hasPartnerLocation: true, isGpsStale: true }), /paused/);
  assert.match(
    gpsRouteNotice({ status: 'ON_THE_WAY', hasPartnerLocation: false, isGpsStale: false, phase: 'GPS_PERMISSION_DENIED' }),
    /sharing is turned off/,
  );
  assert.match(
    gpsRouteNotice({ status: 'ON_THE_WAY', hasPartnerLocation: false, isGpsStale: false, phase: 'LOCATION_UNAVAILABLE', deviceGpsState: 'GPS_DISABLED' }),
    /GPS is switched off/,
  );
  assert.equal(classifyRouteFailure({ code: 'WORKER_LOCATION_STALE', status: 409 }).status, 409);
});

test('a booking never accepts a built-in area point as the service doorstep', () => {
  const Module = require('node:module');
  const load = Module._load;
  const stubs = {
    'react-native': { Platform: { OS: 'android' }, Linking: {}, Alert: {} },
    'expo-location': {},
    '@react-native-async-storage/async-storage': {},
    '../api/client': {},
  };
  Module._load = function (request, ...rest) {
    return request in stubs ? stubs[request] : load.call(this, request, ...rest);
  };
  let service;
  try {
    service = require('../src/services/locationService.ts');
  } finally {
    Module._load = load;
  }
  const { isPlaceholderCoordinate, getCentroidForPincode, PRESET_LOCALITIES } = service;
  // The PIN-code path: any unlisted PIN used to put the destination on this default point.
  const unlisted = getCentroidForPincode('500099');
  assert.equal(isPlaceholderCoordinate(unlisted.latitude, unlisted.longitude), true);
  for (const preset of PRESET_LOCALITIES) assert.equal(isPlaceholderCoordinate(preset.latitude, preset.longitude), true);
  for (const pin of ['500010', '500072', '500104']) {
    const c = getCentroidForPincode(pin);
    assert.equal(isPlaceholderCoordinate(c.latitude, c.longitude), true);
  }
  // A real device or search fix a few metres away is accepted.
  assert.equal(isPlaceholderCoordinate(unlisted.latitude + 0.00004, unlisted.longitude), false);
  const summary = fs.readFileSync(require.resolve('../app/booking/summary.tsx'), 'utf8');
  assert.match(summary, /!isValidCoordinate\(address\.lat, address\.lng\) \|\| isPlaceholderCoordinate\(address\.lat, address\.lng\)/);
});
