/**
 * Pure rules for what the tracking map draws and when the camera follows. Kept free of React / native modules so they
 * are unit-tested without a device.
 */

import { isValidCoordinate } from './coordinates';
import { calculateBearing, calculateHaversineDistance, normalizeHeading } from './trackingMath';

export type MapMode = 'view' | 'picker' | 'tracking';
export interface LatLng {
  latitude: number;
  longitude: number;
}

// ─────────────────────────── customer phone GPS dot ───────────────────────────

/**
 * While tracking, the customer's own phone dot is only useful when the customer is genuinely somewhere other than the
 * service address (e.g. watching from work). At the address it just sits on top of the house marker and confuses.
 */
export const CUSTOMER_GPS_MIN_SEPARATION_M = 150;

export function shouldShowCustomerGpsDot(
  mode: MapMode,
  customerGps: Partial<LatLng> | null | undefined,
  destination: Partial<LatLng> | null | undefined,
): boolean {
  if (!customerGps || !isValidCoordinate(customerGps.latitude, customerGps.longitude)) return false;
  if (mode !== 'tracking') return true;
  if (!destination || !isValidCoordinate(destination.latitude, destination.longitude)) return true;
  return (
    calculateHaversineDistance(
      customerGps.latitude as number,
      customerGps.longitude as number,
      destination.latitude as number,
      destination.longitude as number,
    ) >= CUSTOMER_GPS_MIN_SEPARATION_M
  );
}

/** Accuracy circles beyond this are noise, not information: they are not drawn at all. */
export const CUSTOMER_GPS_MAX_CIRCLE_M = 60;

/**
 * Radius (m) of the customer's accuracy circle, or null for none. Never while tracking, never for an unknown or
 * oversized accuracy (the old fixed 24 m halo was drawn regardless).
 */
export function customerGpsAccuracyRadius(mode: MapMode, accuracyMeters: number | null | undefined): number | null {
  if (mode === 'tracking') return null;
  if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) return null;
  if (accuracyMeters > CUSTOMER_GPS_MAX_CIRCLE_M) return null;
  return Math.max(accuracyMeters, 8);
}

// ─────────────────────────── worker marker heading ───────────────────────────

/** Below this speed a phone's compass/course heading is unreliable (often 0 or -1), so it is not trusted. */
export const MIN_HEADING_SPEED_MPS = 0.8;
/** Movement shorter than this between two fixes is GPS noise, not a direction. */
export const MIN_HEADING_MOVE_M = 3;

export interface BearingInput {
  /** Heading as reported by the partner's device (degrees clockwise from north), if any. */
  heading?: unknown;
  /** Speed in m/s reported by the device, if any. */
  speedMps?: unknown;
  previous: { lat: number; lng: number; bearing: number } | null;
  next: { lat: number; lng: number };
}

/**
 * The bearing to draw on the worker marker. It follows the genuine device heading while moving, derives a direction
 * from real movement when the device gives none, and otherwise HOLDS the last bearing - so a stationary or noisy phone
 * never spins the marker or snaps it north.
 */
export function resolvePartnerBearing({ heading, speedMps, previous, next }: BearingInput): number {
  const held = previous ? normalizeHeading(previous.bearing) : 0;
  const speed = typeof speedMps === 'number' && Number.isFinite(speedMps) ? speedMps : null;
  if (speed !== null && speed < MIN_HEADING_SPEED_MPS) return held;

  if (typeof heading === 'number' && Number.isFinite(heading) && heading >= 0 && heading < 360) {
    return normalizeHeading(heading);
  }

  if (previous) {
    const movedM = calculateHaversineDistance(previous.lat, previous.lng, next.lat, next.lng);
    if (movedM >= MIN_HEADING_MOVE_M) return calculateBearing(previous.lat, previous.lng, next.lat, next.lng);
  }
  return held;
}

// ─────────────────────────── follow-worker camera ───────────────────────────

/** Follow mode re-centres at most this often and only after the worker really moved: no camera work per GPS tick. */
export const FOLLOW_MIN_INTERVAL_MS = 2_000;
export const FOLLOW_MIN_MOVE_M = 6;

export function shouldFollowWorker(args: {
  last: { lat: number; lng: number; at: number } | null;
  worker: LatLng;
  now: number;
}): boolean {
  if (!isValidCoordinate(args.worker.latitude, args.worker.longitude)) return false;
  if (!args.last) return true;
  if (args.now - args.last.at < FOLLOW_MIN_INTERVAL_MS) return false;
  return (
    calculateHaversineDistance(args.last.lat, args.last.lng, args.worker.latitude, args.worker.longitude) >=
    FOLLOW_MIN_MOVE_M
  );
}
