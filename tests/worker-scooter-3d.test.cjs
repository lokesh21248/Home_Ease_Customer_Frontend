const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

const {
  SCOOTER_MAX_LEAN_RAD,
  SCOOTER_MIN_ZOOM_SCALE,
  SCOOTER_MAX_ZOOM_SCALE,
  lerpAngleDeg,
  stabilizeHeadingDeg,
  compassHeadingToThreeYawRad,
  shouldAnimateScooter,
  computeWheelSpinDeltaRad,
  computeScooterLeanRad,
  computeZoomScale,
  isScreenPointVisible,
  interpolateCoordinate,
} = require('../src/services/scooterMotion.ts');

const readRel = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('shortest-arc heading interpolation handles 359° -> 1° and 1° -> 359° without spin wrap', () => {
  assert.ok(Math.abs(lerpAngleDeg(359, 1, 0.5) - 0) < 1e-6);
  assert.ok(Math.abs(lerpAngleDeg(1, 359, 0.5) - 0) < 1e-6);
  assert.equal(lerpAngleDeg(90, 180, 0), 90);
  assert.equal(lerpAngleDeg(90, 180, 1), 180);
  assert.ok(Math.abs(lerpAngleDeg(350, 10, 0.25) - 355) < 1e-6);
});

test('stationary heading jitter deadband keeps heading stable at low speed', () => {
  assert.equal(stabilizeHeadingDeg(120, 121.8, 0.2, 3), 120);
  assert.equal(stabilizeHeadingDeg(120, 126, 0.2, 3), 126);
  assert.ok(Math.abs(stabilizeHeadingDeg(120, 121.8, 6.0, 3) - 121.8) < 1e-6);
  assert.equal(stabilizeHeadingDeg(120, null, 6.0, 3), 120);
});

test('compass heading converts to Three.js yaw accounting for map camera bearing', () => {
  assert.ok(Math.abs(compassHeadingToThreeYawRad(0, 0) - Math.PI) < 1e-6); // North -> up on screen
  assert.ok(Math.abs(compassHeadingToThreeYawRad(90, 0) - Math.PI / 2) < 1e-6); // East -> right
  assert.ok(Math.abs(compassHeadingToThreeYawRad(180, 0) - 0) < 1e-6); // South -> down
  assert.ok(Math.abs(compassHeadingToThreeYawRad(90, 90) - Math.PI) < 1e-6); // East heading + East map = up
});

test('wheel spin and scooter lean strictly stop when stationary, stale, or offline', () => {
  assert.equal(
    shouldAnimateScooter({
      isLive: true,
      isGpsStale: false,
      isInterpolating: true,
      speedMps: 6,
      distanceMeters: 15,
    }),
    true,
  );
  assert.equal(
    shouldAnimateScooter({
      isLive: false,
      isGpsStale: false,
      isInterpolating: true,
      speedMps: 6,
      distanceMeters: 15,
    }),
    false,
  );
  assert.equal(
    shouldAnimateScooter({
      isLive: true,
      isGpsStale: true,
      isInterpolating: true,
      speedMps: 6,
      distanceMeters: 15,
    }),
    false,
  );
  assert.equal(
    shouldAnimateScooter({
      isLive: true,
      isGpsStale: false,
      isInterpolating: true,
      speedMps: 0.2,
      distanceMeters: 15,
    }),
    false,
  );
  assert.equal(computeWheelSpinDeltaRad(10, 0.016, false), 0);
  assert.ok(computeWheelSpinDeltaRad(8, 0.016, true) > computeWheelSpinDeltaRad(4, 0.016, true));
  assert.equal(computeScooterLeanRad(45, 8, false), 0);
  assert.ok(Math.abs(computeScooterLeanRad(999, 20, true)) <= SCOOTER_MAX_LEAN_RAD + 1e-6);
});

test('coordinate interpolation clamps strictly between genuine GPS fixes (never extrapolates)', () => {
  const from = { latitude: 17.44, longitude: 78.38 };
  const to = { latitude: 17.45, longitude: 78.39 };
  assert.deepEqual(interpolateCoordinate(from, to, -1), from);
  assert.deepEqual(interpolateCoordinate(from, to, 2), to);
  const mid = interpolateCoordinate(from, to, 0.5);
  assert.ok(Math.abs(mid.latitude - 17.445) < 1e-6);
  assert.ok(Math.abs(mid.longitude - 78.385) < 1e-6);
});

test('zoom scale and screen viewport culling behave safely across display sizes', () => {
  assert.equal(computeZoomScale(1.0), SCOOTER_MIN_ZOOM_SCALE);
  assert.equal(computeZoomScale(0.0001), SCOOTER_MAX_ZOOM_SCALE);
  assert.ok(computeZoomScale(0.01) >= SCOOTER_MIN_ZOOM_SCALE && computeZoomScale(0.01) <= SCOOTER_MAX_ZOOM_SCALE);
  assert.equal(isScreenPointVisible({ x: 180, y: 320 }, 360, 740), true);
  assert.equal(isScreenPointVisible({ x: -500, y: 320 }, 360, 740), false);
  assert.equal(isScreenPointVisible({ x: NaN, y: 320 }, 360, 740), false);
});

test('procedural 3D scooter and female rider use pure Three.js geometry with zero external assets', () => {
  const scooterSrc = readRel('src/components/map/ScooterModel3D.tsx');
  const riderSrc = readRel('src/components/map/FemaleRiderModel3D.tsx');
  const sceneSrc = readRel('src/components/map/WorkerScooterScene.tsx');

  for (const src of [scooterSrc, riderSrc, sceneSrc]) {
    assert.doesNotMatch(src, /https?:\/\//i);
    assert.doesNotMatch(src, /\.png|\.jpg|\.jpeg|\.webp|\.svg/i);
    assert.doesNotMatch(src, /react-native-svg/);
    assert.match(src, /dispose/);
  }
  assert.match(scooterSrc, /frontWheel/);
  assert.match(scooterSrc, /rearWheel/);
  assert.match(scooterSrc, /headlightMat/);
  assert.match(scooterSrc, /taillightMat/);
  assert.match(scooterSrc, /handlebarPivot/);
  assert.match(riderSrc, /helmetMat/);
  assert.match(riderSrc, /poloMat/);
  assert.match(riderSrc, /trousersMat/);
  assert.match(riderSrc, /backpackMat/);
  assert.match(riderSrc, /shoeMat/);
  assert.match(sceneSrc, /AppState/);
  assert.match(sceneSrc, /isContextLost/);
  assert.match(sceneSrc, /gl\.endFrameEXP/);
  assert.match(sceneSrc, /pointerEvents="none"/);
});

test('3D scooter tracking is enabled by default, supports explicit rollback, and keeps legacy marker fallback', () => {
  const featuresSrc = readRel('src/config/features.ts');
  const mapSrc = readRel('src/components/map/GoogleMapView.tsx');
  const overlaySrc = readRel('src/components/map/WorkerScooterOverlay.tsx');

  assert.match(featuresSrc, /EXPO_PUBLIC_3D_SCOOTER_TRACKING_ENABLED !== 'false'/);
  assert.match(mapSrc, /SCOOTER_3D_TRACKING_ENABLED/);
  assert.match(mapSrc, /!use3DScooter/);
  assert.match(mapSrc, /<MovingWorkerWoman3D/);
  assert.match(mapSrc, /<WorkerScooterOverlay/);
  assert.match(mapSrc, /onFallback=\{\(\) => setGlFallback\(true\)\}/);
  assert.match(overlaySrc, /pointerEvents="none"/);
  assert.match(overlaySrc, /pointForCoordinate|projectCoordinate/);
});
