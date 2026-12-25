/**
 * Pure, dependency-free kinematics and projection helpers for the procedural
 * 3D female rider + electric scooter tracking marker.
 *
 * Kept free of React Native / Three.js / Expo imports so every calculation is
 * unit-tested directly in Node.js (tests/worker-scooter-3d.test.cjs).
 */

import { shortestAngleDistance, normalizeHeading, filterHeadingJitter } from './trackingMath';

export const SCOOTER_WHEEL_RADIUS_METERS = 0.24;
export const SCOOTER_MAX_LEAN_RAD = (14 * Math.PI) / 180; // Subtle max ~14° lean into turns
export const SCOOTER_MIN_MOVING_SPEED_MPS = 0.45; // ~1.6 km/h — prevents stationary creep
export const SCOOTER_MAX_DISPLAY_SPEED_MPS = 28; // ~100 km/h cap for wheel spin sanity
export const SCOOTER_OVERLAY_SIZE_DP = 104;
export const SCOOTER_MIN_ZOOM_SCALE = 0.72;
export const SCOOTER_MAX_ZOOM_SCALE = 1.18;

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ScooterMotionInput {
  isLive: boolean;
  isGpsStale: boolean;
  isInterpolating: boolean;
  speedMps: number;
  distanceMeters: number;
  jitterThresholdMeters?: number;
}

/**
 * Linear interpolation clamped to [0, 1].
 */
export function clamp01(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.min(1, t));
}

/**
 * Smooth ease-in-out cubic curve so coordinate motion glides between real GPS fixes
 * without robotic linear snaps or indefinite extrapolation.
 */
export function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Shortest-arc angular interpolation (handles 359° -> 1° as +2°, never -358°).
 */
export function lerpAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  const safeFrom = normalizeHeading(fromDeg);
  const safeTo = normalizeHeading(toDeg);
  const delta = shortestAngleDistance(safeFrom, safeTo);
  return normalizeHeading(safeFrom + delta * clamp01(t));
}

/**
 * Returns the next stabilized target heading applying stationary deadband jitter filtering.
 */
export function stabilizeHeadingDeg(
  prevHeadingDeg: number,
  incomingHeadingDeg: number | null | undefined,
  speedMps: number,
  deadbandDegrees = 3,
): number {
  if (typeof incomingHeadingDeg !== 'number' || !Number.isFinite(incomingHeadingDeg)) {
    return normalizeHeading(prevHeadingDeg);
  }
  const speedKmh = Math.max(0, Number.isFinite(speedMps) ? speedMps * 3.6 : 0);
  return filterHeadingJitter(prevHeadingDeg, incomingHeadingDeg, speedKmh, deadbandDegrees);
}

/**
 * Converts a compass heading (0° = North, clockwise) and map camera bearing into
 * Three.js Y-axis rotation (radians, counter-clockwise from +Z facing South or
 * -Z facing North).
 *
 * Our scooter model faces +Z forward when rotY = 0? Let's define clearly:
 *   Model local axes: +Z = forward (headlight), +Y = up (helmet), +X = rider's left.
 *   In screen space looking straight down/tilted at north-up map:
 *     North (0°)   -> pointing UP on screen  -> local +Z maps to (0, 0, -1) => rotY = PI
 *     East (90°)   -> pointing RIGHT on screen -> local +Z maps to (1, 0, 0) => rotY = PI/2
 *     South (180°) -> pointing DOWN on screen -> local +Z maps to (0, 0, 1) => rotY = 0
 *     West (270°)  -> pointing LEFT on screen -> local +Z maps to (-1, 0, 0) => rotY = -PI/2
 *   Formula: rotY = PI - (relativeHeadingDeg * PI / 180)
 */
export function compassHeadingToThreeYawRad(
  workerHeadingDeg: number,
  cameraBearingDeg = 0,
): number {
  const relativeDeg = normalizeHeading(workerHeadingDeg - (Number.isFinite(cameraBearingDeg) ? cameraBearingDeg : 0));
  return Math.PI - (relativeDeg * Math.PI) / 180;
}

/**
 * Determines whether wheel spinning / subtle scooter lean animation should run.
 * Strictly FALSE when offline, stale, stationary, or within jitter noise.
 */
export function shouldAnimateScooter(input: ScooterMotionInput): boolean {
  if (!input.isLive || input.isGpsStale || !input.isInterpolating) return false;
  const jitter = input.jitterThresholdMeters ?? 1.5;
  if (input.distanceMeters < jitter) return false;
  return Number.isFinite(input.speedMps) && input.speedMps >= SCOOTER_MIN_MOVING_SPEED_MPS;
}

/**
 * Computes wheel angular advance (radians) proportional to displayed travel speed.
 * Returns 0 when stationary or stale so wheels never spin while parked.
 */
export function computeWheelSpinDeltaRad(
  speedMps: number,
  dtSeconds: number,
  animate: boolean,
  wheelRadiusMeters = SCOOTER_WHEEL_RADIUS_METERS,
): number {
  if (!animate) return 0;
  if (!Number.isFinite(speedMps) || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return 0;
  const clampedSpeed = Math.max(0, Math.min(SCOOTER_MAX_DISPLAY_SPEED_MPS, speedMps));
  if (clampedSpeed < SCOOTER_MIN_MOVING_SPEED_MPS) return 0;
  const safeRadius = wheelRadiusMeters > 0.05 ? wheelRadiusMeters : SCOOTER_WHEEL_RADIUS_METERS;
  // Limit dt to avoid huge spin jumps after background resume
  const safeDt = Math.min(0.1, dtSeconds);
  return (clampedSpeed / safeRadius) * safeDt;
}

/**
 * Computes subtle roll/lean angle (radians) while turning at speed.
 * Positive turnRate (turning right / clockwise) leans right (-Z roll depending on rig).
 */
export function computeScooterLeanRad(
  turnRateDegPerSec: number,
  speedMps: number,
  animate: boolean,
): number {
  if (!animate) return 0;
  if (!Number.isFinite(turnRateDegPerSec) || !Number.isFinite(speedMps)) return 0;
  if (speedMps < SCOOTER_MIN_MOVING_SPEED_MPS) return 0;
  const speedFactor = clamp01((speedMps - SCOOTER_MIN_MOVING_SPEED_MPS) / 8);
  // 45 deg/sec full turn => smooth proportional lean, capped at SCOOTER_MAX_LEAN_RAD
  const normalizedTurn = Math.max(-1, Math.min(1, turnRateDegPerSec / 45));
  return -normalizedTurn * SCOOTER_MAX_LEAN_RAD * speedFactor;
}

/**
 * Computes a zoom-proportional scale factor so the 3D scooter stays balanced from
 * city overview to street-level navigation.
 */
export function computeZoomScale(longitudeDelta?: number | null): number {
  if (typeof longitudeDelta !== 'number' || !Number.isFinite(longitudeDelta) || longitudeDelta <= 0) {
    return 1;
  }
  const approxZoom = Math.log2(360 / longitudeDelta);
  // zoom 12 -> 0.72, zoom 16 -> 1.0, zoom 19 -> 1.18
  const raw = 0.72 + ((approxZoom - 12) / 7) * 0.46;
  return Math.max(SCOOTER_MIN_ZOOM_SCALE, Math.min(SCOOTER_MAX_ZOOM_SCALE, raw));
}

/**
 * Checks whether a projected screen point lies within the visible map viewport
 * (with padding so the scooter exits cleanly instead of popping at the edge).
 */
export function isScreenPointVisible(
  point: ScreenPoint | null | undefined,
  viewportWidth: number,
  viewportHeight: number,
  marginPx = SCOOTER_OVERLAY_SIZE_DP,
): boolean {
  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) return false;
  if (viewportWidth <= 0 || viewportHeight <= 0) return false;
  return (
    point.x >= -marginPx &&
    point.x <= viewportWidth + marginPx &&
    point.y >= -marginPx &&
    point.y <= viewportHeight + marginPx
  );
}

/**
 * Interpolates between two geographic coordinates with clamped easing.
 */
export function interpolateCoordinate(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
  t: number,
): { latitude: number; longitude: number } {
  const eased = easeInOutCubic(t);
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * eased,
    longitude: from.longitude + (to.longitude - from.longitude) * eased,
  };
}
