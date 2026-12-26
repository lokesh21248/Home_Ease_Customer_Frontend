const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

function loadTs(relPath, extraMocks = {}) {
  const filePath = path.join(root, relPath);
  const source = fs.readFileSync(filePath, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const req = (id) => {
    if (id in extraMocks) return extraMocks[id];
    if (id.startsWith('./') || id.startsWith('../')) {
      const target = path.resolve(path.dirname(filePath), id + (id.endsWith('.ts') ? '' : '.ts'));
      if (fs.existsSync(target)) return loadTs(path.relative(root, target), extraMocks);
    }
    return require(id);
  };
  vm.runInNewContext(compiled, {
    require: req,
    module: mod,
    exports: mod.exports,
    process,
    console,
    Date,
    Math,
    Number,
    JSON,
    Promise,
    Set,
    Map,
  }, { filename: filePath });
  return mod.exports;
}

test('acceptsAssignmentVersion rejects stale assignment generation frames', () => {
  const r = loadTs('src/services/trackingRecovery.ts');
  assert.equal(r.acceptsAssignmentVersion(undefined, 'v1'), true);
  assert.equal(r.acceptsAssignmentVersion('v1', null), true);
  assert.equal(r.acceptsAssignmentVersion('v1', 'v1'), true);
  assert.equal(r.acceptsAssignmentVersion('v0', 'v1'), false);
  assert.equal(r.acceptsAssignmentVersion('v2', 'v1'), false);
});

test('shouldAcceptBookingStageTransition blocks out-of-order lifecycle regressions', () => {
  const r = loadTs('src/services/trackingRecovery.ts');
  assert.equal(r.shouldAcceptBookingStageTransition('ACCEPTED', 'ON_THE_WAY'), true);
  assert.equal(r.shouldAcceptBookingStageTransition('ON_THE_WAY', 'ARRIVED'), true);
  assert.equal(r.shouldAcceptBookingStageTransition('ARRIVED', 'IN_PROGRESS'), true);
  assert.equal(r.shouldAcceptBookingStageTransition('IN_PROGRESS', 'COMPLETED'), true);
  assert.equal(r.shouldAcceptBookingStageTransition('ON_THE_WAY', 'CANCELLED'), true);

  // Regressions must be rejected
  assert.equal(r.shouldAcceptBookingStageTransition('IN_PROGRESS', 'ON_THE_WAY'), false);
  assert.equal(r.shouldAcceptBookingStageTransition('ARRIVED', 'ON_THE_WAY'), false);
  assert.equal(r.shouldAcceptBookingStageTransition('COMPLETED', 'ARRIVED'), false);
  assert.equal(r.shouldAcceptBookingStageTransition('CANCELLED', 'ON_THE_WAY'), false);
  assert.equal(r.shouldAcceptBookingStageTransition('CANCELLED', 'ARRIVED'), false);
});

test('formatTrackingStatusLabel renders exact states distinguishing WS from worker GPS', () => {
  const r = loadTs('src/services/trackingRecovery.ts');
  assert.equal(
    r.formatTrackingStatusLabel({
      connectionStatus: 'CONNECTING',
      isTravelActive: true,
      hasPartnerLocation: false,
      isGpsStale: false,
      lastUpdateTimestamp: null,
    }),
    'Connecting to your professional',
  );
  assert.equal(
    r.formatTrackingStatusLabel({
      connectionStatus: 'CONNECTED',
      isTravelActive: true,
      hasPartnerLocation: false,
      isGpsStale: false,
      lastUpdateTimestamp: null,
    }),
    'Waiting for location update',
  );
  assert.equal(
    r.formatTrackingStatusLabel({
      connectionStatus: 'CONNECTED',
      isTravelActive: true,
      hasPartnerLocation: true,
      isGpsStale: false,
      lastUpdateTimestamp: 100_000,
    }),
    'Live tracking active',
  );
  assert.equal(
    r.formatTrackingStatusLabel({
      connectionStatus: 'DISCONNECTED',
      isTravelActive: true,
      hasPartnerLocation: true,
      isGpsStale: false,
      lastUpdateTimestamp: 100_000,
    }),
    'Reconnecting',
  );
  assert.equal(
    r.formatTrackingStatusLabel({
      connectionStatus: 'CONNECTED',
      isTravelActive: true,
      hasPartnerLocation: true,
      isGpsStale: true,
      lastUpdateTimestamp: 100_000,
      nowMs: 135_000,
    }),
    'Last updated 35 seconds ago',
  );
});

test('recommendedAnimationDurationMs clamps to 600-1000ms under reliability mode', () => {
  const motion = loadTs('src/services/workerMarkerMotion.ts');
  assert.equal(motion.recommendedAnimationDurationMs(200, 5000, true), 600);
  assert.equal(motion.recommendedAnimationDurationMs(850, 5000, true), 850);
  assert.equal(motion.recommendedAnimationDurationMs(2500, 5000, true), 1000);
  assert.equal(motion.recommendedAnimationDurationMs(null, 5000, true), 1000);
  assert.equal(motion.recommendedAnimationDurationMs(null, 5000, false), 4600);
});

test('MarkerKalman suppresses stationary jitter, follows real travel, and resets after 30s gap', () => {
  const { MarkerKalman } = loadTs('src/services/trackingRecovery.ts');
  const k = new MarkerKalman();
  const baseLat = 17.4485;
  const baseLng = 78.3748;
  const p0 = k.update({ lat: baseLat, lng: baseLng, bearing: 90 }, 1000, 15, 0);
  assert.equal(p0.lat, baseLat);

  // Small stationary GPS jitter should be heavily damped and keep bearing
  const p1 = k.update({ lat: baseLat + 0.00005, lng: baseLng + 0.00005, bearing: 210 }, 6000, 15, 0.2);
  assert.ok(Math.abs(p1.lat - baseLat) < 0.00003);
  assert.equal(p1.bearing, 90);

  // Gap >= 30s resets filter state cleanly to incoming coordinate
  const p2 = k.update({ lat: 17.4600, lng: 78.3800, bearing: 45 }, 40_000, 10, 8);
  assert.equal(p2.lat, 17.4600);
  assert.equal(p2.lng, 78.3800);
  assert.equal(p2.bearing, 45);
});

test('TrackingWatchdog deduplicates outbox refresh IDs and restarts only on silent socket with fresh REST', () => {
  const { TrackingWatchdog } = loadTs('src/services/trackingRecovery.ts');
  const w = new TrackingWatchdog();
  assert.equal(w.acceptRefresh('10'), true);
  assert.equal(w.acceptRefresh('10'), false);
  assert.equal(w.acceptRefresh('9'), false);
  assert.equal(w.acceptRefresh('11'), true);
  assert.equal(w.acceptRefresh('not-an-id'), false);

  w.connected(1000);
  // Missing GPS (freshRest = false) must NOT restart the socket
  assert.equal(w.shouldRestart(30_000, null, false), false);
  // Silent socket >= 20s with fresh REST triggers exactly one restart within 60s
  assert.equal(w.shouldRestart(25_000, null, true), true);
  assert.equal(w.shouldRestart(35_000, null, true), false);
});

test('useLiveTracking and routing propagate etaAvailable, etaStale, staleNotice, and STALE_WARNING handling', () => {
  const routingSrc = fs.readFileSync(path.join(root, 'src/services/routing.ts'), 'utf8');
  assert.match(routingSrc, /etaAvailable:\s*response\.etaAvailable/);
  assert.match(routingSrc, /etaStale:\s*response\.etaStale === true/);
  assert.match(routingSrc, /staleNotice:\s*response\.staleNotice \?\? null/);

  const hookSrc = fs.readFileSync(path.join(root, 'src/hooks/useLiveTracking.ts'), 'utf8');
  assert.match(hookSrc, /route\.etaAvailable === false/);
  assert.match(hookSrc, /route\.etaStale === true/);
  assert.match(hookSrc, /STALE_WARNING/);
  assert.match(hookSrc, /TRACKING_STALE_WARNING/);
  assert.match(hookSrc, /trackingStatus === 'STALE_WARNING'/);
  assert.match(hookSrc, /acceptsAssignmentVersion/);
  assert.match(hookSrc, /formatTrackingStatusLabel/);

  const trackScreenSrc = fs.readFileSync(path.join(root, 'app/booking/track/[id].tsx'), 'utf8');
  assert.match(trackScreenSrc, /shouldAcceptBookingStageTransition/);
  assert.match(trackScreenSrc, /trackingStatusLabel/);
});

test('Customer TrackingLifecycleManager never resurrects STOPPED session or closes on stale warnings', () => {
  const { TrackingLifecycleManager } = loadTs('src/services/TrackingLifecycleManager.ts');
  const mgr = TrackingLifecycleManager.getInstance();
  const id = 'booking-regression-lifecycle';
  mgr.clearSession(id);
  mgr.markTravelling(id);
  assert.equal(mgr.getState(id), 'ACTIVE');

  // Stale warnings from either backend must keep session ACTIVE
  mgr.processRemoteEvent(id, { type: 'TRACKING_STALE_WARNING', status: 'ON_THE_WAY', trackingStatus: 'STALE_WARNING', trackingActive: false });
  assert.equal(mgr.getState(id), 'ACTIVE');
  mgr.processRemoteEvent(id, { status: 'STALE_WARNING', stale: true });
  assert.equal(mgr.getState(id), 'ACTIVE');

  // Once STOPPED (IN_PROGRESS/COMPLETED/CANCELLED), a late ON_THE_WAY event must not resurrect ACTIVE
  mgr.stopTracking(id, 'IN_PROGRESS');
  assert.equal(mgr.getState(id), 'STOPPED');
  mgr.processRemoteEvent(id, { type: 'WORKER_ON_THE_WAY', status: 'ON_THE_WAY' });
  assert.equal(mgr.getState(id), 'STOPPED');
  mgr.clearSession(id);
});

test('a failed arrival PIN read waits for retry and parallel requests share one call', async () => {
  const { createArrivalPinReader } = loadTs('src/services/arrivalPin.ts');
  let calls = 0;
  const results = [];
  const reader = createArrivalPinReader('b1', async () => {
    if (++calls === 1) throw Error('unavailable');
    return { bookingId: 'b1', status: 'ARRIVED', pinCode: '0123' };
  }, result => results.push(result));
  await Promise.all([reader.read(), reader.read()]);
  assert.equal(calls, 1);
  assert.equal(results[0].failed, true);
  await reader.read();
  await reader.read();
  assert.equal(calls, 2);
  assert.equal(results[1].pin, '0123');
});

test('arrival PIN rejects another booking, a different stage or a late result after cancellation', async () => {
  const { createArrivalPinReader } = loadTs('src/services/arrivalPin.ts');
  const results = [];
  for (const fields of [{bookingId:'b2'}, {status:'CANCELLED'}, {pinCode:'****'}]) {
    const reader = createArrivalPinReader('b1', async () => ({
      bookingId:'b1', status:'ARRIVED', pinCode:'1234', ...fields
    }), result => results.push(result));
    await reader.read();
  }
  assert.ok(results.length === 3 && results.every(r => r.failed && !r.pin));
  const pending = createArrivalPinReader('b1', async () => ({
    bookingId:'b1', status:'ARRIVED', pinCode:'1234'
  }), result => results.push(result));
  const read = pending.read();
  pending.close();
  await read;
  assert.equal(results.length, 3);
});

test('servicePersonTrackingService enforces <=50m accuracy, m/s speed, genuine device timestamps, and no devSimulate styles remain', () => {
  const svcSrc = fs.readFileSync(path.join(root, 'src/services/servicePersonTrackingService.ts'), 'utf8');
  assert.match(svcSrc, /coords\.accuracy <= 50/);
  assert.doesNotMatch(svcSrc, /coords\.speed \* 3\.6/);
  assert.doesNotMatch(svcSrc, /timestamp:\s*Date\.now\(\)/);
  assert.match(svcSrc, /timestamp:\s*deviceTimestamp/);

  const trackScreenSrc = fs.readFileSync(path.join(root, 'app/booking/track/[id].tsx'), 'utf8');
  assert.doesNotMatch(trackScreenSrc, /devSimulateBtn/);
});
