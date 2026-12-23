import { calculateHaversineDistance } from './trackingMath';

type Measurement = { lat: number; lng: number; bearing: number };
type Estimate = Measurement & { at: number; variance: number };

/** Isotropic position Kalman filter. Variances are in m². Only the customer marker uses the estimate. */
export class MarkerKalman {
  private last: Estimate | null = null;

  reset() { this.last = null; }

  update(point: Measurement, timestamp: number, accuracy?: number | null, speed?: number | null): Measurement {
    const prior = this.last;
    const sigma = typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0
      ? Math.max(3, Math.min(50, accuracy)) : 12;
    const variance = sigma * sigma;
    if (!prior || timestamp - prior.at >= 30_000 || Math.abs(point.lng - prior.lng) > 180) {
      this.last = { ...point, at: timestamp, variance };
      return point;
    }
    if (timestamp <= prior.at) return { lat: prior.lat, lng: prior.lng, bearing: prior.bearing };
    const dt = (timestamp - prior.at) / 1000;
    const distance = calculateHaversineDistance(prior.lat, prior.lng, point.lat, point.lng);
    const motion = typeof speed === 'number' && Number.isFinite(speed) && speed >= 0 ? speed : 0;
    const stationary = motion < 0.7 && distance < Math.min(12, sigma * 1.2);
    // Increase process noise during travel, preserving real turns without extrapolating into missing fixes.
    const drift = stationary ? 0.4 : Math.max(1.5, Math.min(40, motion), distance / Math.max(1, dt));
    const predictedVariance = prior.variance + (drift * dt) ** 2;
    const gain = predictedVariance / (predictedVariance + variance);
    const filtered = {
      lat: prior.lat + gain * (point.lat - prior.lat),
      lng: prior.lng + gain * (point.lng - prior.lng),
      bearing: stationary ? prior.bearing : point.bearing,
    };
    this.last = { ...filtered, at: timestamp, variance: (1 - gain) * predictedVariance };
    return filtered;
  }
}

/** A connected socket is suspect only if REST proves newer fixes exist. Missing GPS alone never reconnects it. */
export class TrackingWatchdog {
  private connectedAt: number | null = null;
  private lastRestart: number | null = null;
  private lastRefreshId: string | null = null;

  connected(now: number) { this.connectedAt = now; }
  disconnected() { this.connectedAt = null; }
  reset() { this.connectedAt = null; this.lastRestart = null; this.lastRefreshId = null; }

  shouldRestart(now: number, lastWs: number | null, freshRest: boolean): boolean {
    if (!freshRest || this.connectedAt === null ||
        now - Math.max(this.connectedAt, lastWs ?? 0) < 20_000 ||
        (this.lastRestart !== null && now - this.lastRestart < 60_000)) return false;
    this.lastRestart = now;
    return true;
  }

  /** Outbox deliveries request an authoritative read. Ignore duplicate and older delivery IDs. */
  acceptRefresh(id: unknown): boolean {
    if (typeof id !== 'string' || !/^[1-9][0-9]{0,18}$/.test(id)) return false;
    const last = this.lastRefreshId;
    if (last && (last.length > id.length || (last.length === id.length && last >= id))) return false;
    this.lastRefreshId = id;
    return true;
  }
}

export function acceptsSequence(value: unknown, last: number | null): boolean {
  // Permit a legacy unsequenced source until the first sequenced point.
  if (value == null) return last === null;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && (last === null || value > last);
}

/**
 * Prevents frames from an earlier assignment generation from overwriting the current tracking session
 * even when the same worker is reassigned to the booking.
 */
export function acceptsAssignmentVersion(incoming: unknown, last: string | null): boolean {
  if (typeof incoming !== 'string' || !incoming.trim()) return true;
  if (!last) return true;
  return incoming === last;
}

const STAGE_RANK: Record<string, number> = {
  REQUESTED: 10,
  SEARCHING: 10,
  WORKER_NOT_FOUND: 15,
  CONFIRMED: 20,
  ACCEPTED: 20,
  ON_THE_WAY: 30,
  ARRIVED: 40,
  IN_PROGRESS: 50,
  COMPLETED: 60,
  CANCELLED: 70,
};

/**
 * Monotonic booking stage guard so delayed/out-of-order outbox or WebSocket events can never
 * reverse an already-advanced booking status (e.g. IN_PROGRESS -> ON_THE_WAY or COMPLETED -> ARRIVED).
 */
export function shouldAcceptBookingStageTransition(
  currentStatus: string | null | undefined,
  incomingStatus: string | null | undefined,
): boolean {
  if (!incomingStatus) return false;
  const next = incomingStatus.toUpperCase();
  if (!(next in STAGE_RANK)) return false;
  if (!currentStatus) return true;
  const curr = currentStatus.toUpperCase();
  if (curr === next) return true;
  // Reassignment can intentionally return a booking from ACCEPTED/ON_THE_WAY back to SEARCHING only via
  // explicit authoritative refresh; normal event regression is blocked.
  if (curr === 'COMPLETED' || curr === 'CANCELLED') return false;
  if (!(curr in STAGE_RANK)) return true;
  return STAGE_RANK[next] >= STAGE_RANK[curr];
}

/** Safe customer-facing status labels distinguishing WebSocket connectivity from worker GPS state. */
export function formatTrackingStatusLabel(input: {
  connectionStatus: 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'AUTH_ERROR';
  isTravelActive: boolean;
  hasPartnerLocation: boolean;
  isGpsStale: boolean;
  lastUpdateTimestamp: number | null;
  nowMs?: number;
}): string {
  if (!input.isTravelActive) return '';
  if (input.connectionStatus === 'CONNECTING' && !input.hasPartnerLocation) {
    return 'Connecting to your professional';
  }
  if (input.connectionStatus === 'DISCONNECTED' || input.connectionStatus === 'AUTH_ERROR') {
    return input.hasPartnerLocation ? 'Reconnecting' : 'Connecting to your professional';
  }
  if (!input.hasPartnerLocation) {
    return 'Waiting for location update';
  }
  if (input.isGpsStale) {
    if (input.lastUpdateTimestamp !== null) {
      const ageSec = Math.max(0, Math.round(((input.nowMs ?? Date.now()) - input.lastUpdateTimestamp) / 1000));
      return `Last updated ${ageSec} seconds ago`;
    }
    return 'Waiting for location update';
  }
  return 'Live tracking active';
}

/** Non-PII diagnostics counters (no JWTs, PINs, or precise GPS coordinates). */
export interface CustomerTrackingDiagnostics {
  wsDisconnects: number;
  wsRecoveries: number;
  restFallbackActivations: number;
  rejectedDuplicateFrames: number;
  rejectedStaleFrames: number;
  rejectedReassignmentFrames: number;
  staleWarningsReceived: number;
  routeFallbacksUsed: number;
  lastGpsToCustomerLatencyMs: number | null;
}

export function createTrackingDiagnostics(): CustomerTrackingDiagnostics {
  return {
    wsDisconnects: 0,
    wsRecoveries: 0,
    restFallbackActivations: 0,
    rejectedDuplicateFrames: 0,
    rejectedStaleFrames: 0,
    rejectedReassignmentFrames: 0,
    staleWarningsReceived: 0,
    routeFallbacksUsed: 0,
    lastGpsToCustomerLatencyMs: null,
  };
}
