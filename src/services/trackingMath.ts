import { isValidCoordinate } from './coordinates';

export interface RouteRequestAnchor {
  lat: number;
  lng: number;
  requestedAt: number;
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return 'Unavailable';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Unavailable';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min${minutes === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const earthRadius = 6371e3;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitude1 = toRadians(lat1);
  const latitude2 = toRadians(lat2);
  const deltaLatitude = toRadians(lat2 - lat1);
  const deltaLongitude = toRadians(lon2 - lon1);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(latitude1) * Math.cos(latitude2) * Math.sin(deltaLongitude / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateBearing(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;
  const y = Math.sin(toRadians(lon2 - lon1)) * Math.cos(toRadians(lat2));
  const x =
    Math.cos(toRadians(lat1)) * Math.sin(toRadians(lat2)) -
    Math.sin(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.cos(toRadians(lon2 - lon1));
  return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

export function shouldRecalculateRoute(
  previous: RouteRequestAnchor | null,
  next: { lat: number; lng: number },
  now: number,
  movementThresholdMeters = 75,
  maxRouteAgeMs = 45_000,
): boolean {
  if (!isValidCoordinate(next.lat, next.lng)) return false;
  if (!previous) return true;
  const age = now - previous.requestedAt;
  return (
    age >= maxRouteAgeMs ||
    calculateHaversineDistance(previous.lat, previous.lng, next.lat, next.lng) >=
      movementThresholdMeters
  );
}

export function parseLocationTimestamp(value?: string | number): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Ordering check for location frames: accept only frames newer than the last accepted one.
 *
 * Both timestamps come from the PARTNER's phone, so they are comparable with each other. They are deliberately NOT
 * compared with this (customer) phone's clock: two phones' clocks routinely differ by minutes, and the old
 * `incoming <= now + 60 s` rule dropped every frame from a partner whose clock ran fast, freezing the marker.
 * (The server already clamps future device timestamps.) The third argument is kept for call-site compatibility.
 */
export function isAcceptableLocationTimestamp(
  incoming: number,
  previous: number | null,
  _ignoredLocalNow?: number,
): boolean {
  return Number.isFinite(incoming) && incoming > 0 && (previous === null || incoming > previous);
}

/**
 * Freshness of the partner's location measured on THIS phone's clock only: time since the last accepted frame was
 * RECEIVED here. Immune to clock skew between the two phones. Matches the server's 30 s live window by default.
 */
export function isLocationStale(lastReceivedLocalMs: number | null, nowLocalMs: number, staleAfterMs = 30_000): boolean {
  return lastReceivedLocalMs === null || nowLocalMs - lastReceivedLocalMs > staleAfterMs;
}

/**
 * Calculates the shortest angular difference between two headings in degrees (-180 to 180).
 * Perfectly handles the 359° -> 1° (+2°) and 1° -> 359° (-2°) transition without wrapping around.
 */
export function shortestAngleDistance(fromAngle: number, toAngle: number): number {
  return ((((toAngle - fromAngle) % 360) + 540) % 360) - 180;
}

/**
 * Normalizes any heading angle into standard [0, 360) compass degree range.
 */
export function normalizeHeading(heading: number): number {
  if (!Number.isFinite(heading)) return 0;
  return ((heading % 360) + 360) % 360;
}

/**
 * Validates whether an incoming GPS coordinate transition is physically possible.
 * Rejects telemetry teleportation jumps exceeding maxSpeedKmh (default 150 km/h).
 */
export function isSensibleGpsJump(
  prevLat: number,
  prevLng: number,
  nextLat: number,
  nextLng: number,
  timeDeltaMs: number,
  maxSpeedKmh = 150,
): boolean {
  if (!isValidCoordinate(prevLat, prevLng) || !isValidCoordinate(nextLat, nextLng)) return false;
  if (!Number.isFinite(timeDeltaMs) || timeDeltaMs <= 0) return true; // first frame or unknown interval
  const distanceMeters = calculateHaversineDistance(prevLat, prevLng, nextLat, nextLng);
  if (distanceMeters < 30) return true; // Small movements are always acceptable
  const speedKmh = (distanceMeters / (timeDeltaMs / 1000)) * 3.6;
  return speedKmh <= maxSpeedKmh;
}

/**
 * Filters out heading jitter when stationary or moving very slowly.
 * Retains previous heading if angle change is less than deadband degrees.
 */
export function filterHeadingJitter(
  prevHeading: number,
  newHeading: number,
  speedKmh = 0,
  deadbandDegrees = 3,
): number {
  if (!Number.isFinite(newHeading)) return normalizeHeading(prevHeading);
  if (!Number.isFinite(prevHeading)) return normalizeHeading(newHeading);
  const diff = Math.abs(shortestAngleDistance(prevHeading, newHeading));
  // If moving very slowly and change is below deadband, retain heading
  if (speedKmh < 2 && diff < deadbandDegrees) {
    return normalizeHeading(prevHeading);
  }
  return normalizeHeading(newHeading);
}

/** Recover from silent sockets even when STOMP reports CONNECTED. Only accepted frames count. */
export function needsLocationRecovery(now: number, lastAcceptedWs: number | null,
  lastPollStarted: number | null, connected: boolean, hasLocation: boolean, stale: boolean,
  intervalMs: number): boolean {
  if (lastPollStarted !== null && now - lastPollStarted < Math.max(3000, intervalMs)) return false;
  return !connected || !hasLocation || stale || lastAcceptedWs === null || now - lastAcceptedWs >= 8000;
}
