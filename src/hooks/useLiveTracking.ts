import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Client, ReconnectionTimeMode, type StompSubscription } from '@stomp/stompjs';
import {
  trackingApi,
  TRACKING_WS_URL,
  getAuthHeaders,
  ApiError,
  type TrackingLocationResponse,
  type TrackingSnapshot,
} from '../api/client';
import {
  RouteRequestError,
  fetchBookingRoute,
  formatDistance,
  formatDuration,
  type BookingRoute,
} from '../services/routing';
import {
  isAcceptableLocationTimestamp,
  needsLocationRecovery,
  isLocationStale,
  isSensibleGpsJump,
  parseLocationTimestamp,
} from '../services/trackingMath';
import { isValidCoordinate, type LatLngCoordinate } from '../services/coordinates';
import { resolvePartnerBearing } from '../services/mapMarkers';
import { computeRemaining, projectOntoRoute, sliceRemainingRoute } from '../services/routeGeometry';
import {
  ROUTE_POLICY,
  backoffMs,
  classifyRouteFailure,
  decideRouteFetch,
  gpsRouteNotice,
  initialRoutePolicyState,
  nextOffRouteStrikes,
  type RouteFailure,
  type RouteFetchReason,
} from '../services/routePolicy';
import {
  acceptsAssignmentVersion,
  acceptsSequence,
  createTrackingDiagnostics,
  formatTrackingStatusLabel,
  MarkerKalman,
  TrackingWatchdog,
  type CustomerTrackingDiagnostics,
} from '../services/trackingRecovery';
import { trackingLifecycleManager } from '../services/TrackingLifecycleManager';
import { TRACKING_TRANSPORT } from '../config/features';

export interface PartnerCoordinate {
  lat: number;
  lng: number;
  bearing: number;
  /** Optional genuine device speed in m/s from backend telemetry (used by 3D scooter wheel spin). */
  speedMps?: number | null;
}

type ConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'AUTH_ERROR';

interface UseLiveTrackingProps {
  bookingId?: string;
  bookingType?: 'INSTANT' | 'SCHEDULED' | string | null;
  status?: string;
  workerId?: string | null;
  /** Booking has an assigned worker and is in a travel status. */
  enabled?: boolean;
  /** HTTP fallback poll interval, used ONLY while the WebSocket is disconnected. */
  pollIntervalMs?: number;
  /**
   * Called for booking lifecycle events (accepted / arrived / started / completed / cancelled) received on the
   * single shared socket. Location frames are not forwarded.
   */
  onBookingEvent?: (event: Record<string, unknown>) => void;
}

/** Same live window as the server (homeease.tracking.live-window-seconds). */
const RELIABILITY_ENABLED = process.env.EXPO_PUBLIC_TRACKING_RELIABILITY_ENABLED === 'true';
const FILTER_MARKER = RELIABILITY_ENABLED && process.env.EXPO_PUBLIC_TRACKING_KALMAN_ENABLED === 'true';
const GPS_STALE_MS = 30_000;
const SNAPSHOT_POLL_MS = 20_000;
const isFinalStatus = (s?: string) => s === 'COMPLETED' || s === 'CANCELLED';
const isTerminalForTravel = (s?: string) =>
  s === 'COMPLETED' || s === 'CANCELLED' || s === 'ARRIVED' || s === 'IN_PROGRESS';

export function useLiveTracking({
  bookingId,
  bookingType,
  status,
  workerId,
  enabled = true,
  pollIntervalMs = 7_000,
  onBookingEvent,
}: UseLiveTrackingProps) {
  const [partnerPos, setPartnerPos] = useState<PartnerCoordinate | null>(null);
  const [marker, setMarker] = useState<PartnerCoordinate | null>(null);
  const [filter] = useState(() => new MarkerKalman());
  const [watchdog] = useState(() => new TrackingWatchdog());
  const [hasPartnerLocation, setHasPartnerLocation] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('DISCONNECTED');
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [route, setRoute] = useState<BookingRoute | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeFailure, setRouteFailure] = useState<RouteFailure | null>(null);
  const routeFailureRef = useRef<RouteFailure | null>(null);
  routeFailureRef.current = routeFailure;
  const [trackingEnded, setTrackingEnded] = useState(false);
  const [lastUpdateTimestamp, setLastUpdateTimestamp] = useState<number | null>(null);
  const [isGpsStale, setIsGpsStale] = useState(false);
  const [recommendedAnimationMs, setRecommendedAnimationMs] = useState<number | null>(null);
  /** Server-side tracking phase + partner device state (why there may be no location). */
  const [serverSnapshot, setServerSnapshot] = useState<TrackingSnapshot | null>(null);
  const serverSnapshotRef = useRef<TrackingSnapshot | null>(null);
  serverSnapshotRef.current = serverSnapshot;
  // Wall clock for display-only derivations (route age). Updated by the 5 s staleness timer, never in render.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const diagnosticsRef = useRef<CustomerTrackingDiagnostics>(createTrackingDiagnostics());
  const serverPollIntervalHintRef = useRef<number | null>(null);
  const lastAssignmentVersionRef = useRef<string | null>(null);
  const hadConnectedOnceRef = useRef(false);

  // ── refs: always-current values for callbacks that must not re-subscribe on every render ──
  const activeBookingIdRef = useRef(bookingId);
  activeBookingIdRef.current = bookingId;
  const onBookingEventRef = useRef(onBookingEvent);
  onBookingEventRef.current = onBookingEvent;

  const clientRef = useRef<Client | null>(null);
  const trackingSubRef = useRef<StompSubscription[]>([]);
  const bookingSubRef = useRef<StompSubscription[]>([]);

  const partnerRef = useRef<PartnerCoordinate | null>(null);
  const routeRef = useRef<BookingRoute | null>(null);
  /** Partner-device timestamp of the last accepted frame: ORDERING only (compared with the partner's own clock). */
  const lastUpdateRef = useRef<number | null>(null);
  /** This phone's clock when the last accepted frame ARRIVED: freshness / "updated X s ago" (immune to clock skew). */
  const lastReceivedRef = useRef<number | null>(null);
  /** Server-assigned monotonic sequence counter: discards out-of-order packets. */
  const lastSequenceRef = useRef<number | null>(null);
  /** Segment index along the route for EatClub-style progressive route shortening without jumps. */
  const lastSegmentIndexRef = useRef<number>(0);
  /** Timestamp of the last location message received over WebSocket. */
  const lastSocketLocationAtRef = useRef<number | null>(null);
  const lastPollStartedRef = useRef<number | null>(null);
  const expectedWorkerRef = useRef(workerId);
  expectedWorkerRef.current = workerId;

  const policyRef = useRef(initialRoutePolicyState());
  /** Last route outcome written to the log, so only changes are logged. */
  const routeLogRef = useRef('');
  const failuresRef = useRef(0);
  const routeSeqRef = useRef(0);
  const routeAbortRef = useRef<AbortController | null>(null);

  const pollInFlightRef = useRef(false);
  const pollAbortRef = useRef<AbortController | null>(null);
  const authBlockedRef = useRef(false);
  const appStateRef = useRef<string>(AppState.currentState || 'active');
  const restFailuresRef = useRef(0);
  const restRetryAfterUntilRef = useRef<number>(0);
  // Latest-callback holders (synced in effects below) so the long-lived socket never captures stale closures.
  const handleFrameRef = useRef<(body: string, id: string) => void>(() => {});
  const refreshLocationRef = useRef<() => Promise<void>>(async () => {});

  const allowWebSocket = TRACKING_TRANSPORT !== 'polling';
  const allowPeriodicPolling = TRACKING_TRANSPORT !== 'websocket';
  // Explicit booking-type enforcement inside the tracking layer itself:
  // SCHEDULED or unknown/loading booking types must NEVER open a tracking socket or poll live GPS.
  const isExplicitlyInstant = String(bookingType || '').trim().toUpperCase() === 'INSTANT';
  const isTravelStage = trackingLifecycleManager.isTravelTrackingAuthorized(bookingId, status, bookingType);
  const trackingActive = Boolean(
    bookingId && enabled && isExplicitlyInstant && isTravelStage && !isTerminalForTravel(status) && !trackingEnded,
  );
  const trackingActiveRef = useRef(trackingActive);
  trackingActiveRef.current = trackingActive;
  const socketWorker = RELIABILITY_ENABLED ? workerId : undefined;
  const socketWanted = allowWebSocket && Boolean(bookingId) && isExplicitlyInstant && !isFinalStatus(status);

  // ───────────────────────── route (policy-driven, stale-safe) ─────────────────────────

  const cancelRouteWork = useCallback(() => {
    routeSeqRef.current += 1; // invalidates any response still in flight
    routeAbortRef.current?.abort();
    routeAbortRef.current = null;
    setRouteLoading(false);
  }, []);

  const runRouteFetch = useCallback(async (id: string, reason: RouteFetchReason) => {
    const policy = policyRef.current;
    policy.inFlight = true;
    policy.lastAttemptAt = Date.now();
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;
    const seq = ++routeSeqRef.current;
    setRouteLoading(true);

    // A response is only applied if nothing newer started and the booking/policy has not been reset.
    const isCurrent = () =>
      seq === routeSeqRef.current &&
      policy === policyRef.current &&
      id === activeBookingIdRef.current &&
      !controller.signal.aborted;

    try {
      const result = await fetchBookingRoute(id, reason, controller.signal);
      if (!isCurrent()) return;
      // Diagnostics for device testing (adb logcat): outcome only, never coordinates or credentials.
      if (routeLogRef.current !== 'OK') {
        routeLogRef.current = 'OK';
        console.log(
          `[LiveRoute] booking ${id}: road route received (${result.polylineCoordinates.length} points, ${result.distanceMeters} m)`,
        );
      }
      routeRef.current = result;
      lastSegmentIndexRef.current = 0;
      setRoute(result);
      if (RELIABILITY_ENABLED && result.stale) {
        diagnosticsRef.current.routeFallbacksUsed += 1;
        const failure = classifyRouteFailure({ code: 'ROUTING_PROVIDER_ERROR', retryAfterSeconds: result.refreshAfterSeconds });
        setRouteFailure(failure);
        failuresRef.current += 1;
        policy.hasRoute = true;
        policy.retryNotBefore = Date.now() + backoffMs(failuresRef.current, failure.retryAfterSeconds);
        return;
      }
      setRouteFailure(null);
      failuresRef.current = 0;
      policy.hasRoute = true;
      policy.lastSuccessAt = Date.now();
      policy.retryNotBefore = null;
      policy.offRouteStrikes = 0;
    } catch (error) {
      if (!isCurrent()) return;
      const failure =
        error instanceof RouteRequestError ? error.failure : classifyRouteFailure({ network: true });
      failuresRef.current += 1;
      const outcome = `HTTP ${failure.status ?? 'none'} ${failure.code}`;
      if (routeLogRef.current !== outcome) {
        routeLogRef.current = outcome;
        console.warn(`[LiveRoute] booking ${id}: GET /tracking/{bookingId}/route failed: ${outcome}`);
      }
      setRouteFailure(failure);
      if (failure.fatal) {
        policy.fatal = true;
      } else {
        const wait = backoffMs(failuresRef.current, failure.retryAfterSeconds);
        policy.retryNotBefore =
          Date.now() + (failure.slowRetry ? Math.max(ROUTE_POLICY.SLOW_RETRY_MS, wait) : wait);
      }
    } finally {
      if (policy === policyRef.current && seq === routeSeqRef.current) {
        policy.inFlight = false;
        setRouteLoading(false);
      }
    }
  }, []);

    const evaluateRoute = useCallback(() => {
    const id = activeBookingIdRef.current;
    if (!id || !trackingActiveRef.current || !partnerRef.current || appStateRef.current !== 'active') return;
    const decision = decideRouteFetch(policyRef.current, Date.now());
    if (decision.fetch) void runRouteFetch(id, decision.reason);
  }, [runRouteFetch]);

  // ───────────────────────── incoming location ─────────────────────────

  const endTracking = useCallback(() => {
    if (RELIABILITY_ENABLED) trackingActiveRef.current = false;
    setTrackingEnded(true);
    cancelRouteWork();
    pollAbortRef.current?.abort();
    trackingSubRef.current.forEach((sub) => {
      try { sub.unsubscribe(); } catch {}
    });
    trackingSubRef.current = [];
  }, [cancelRouteWork]);

  const applyLocation = useCallback(
    (
      payload: TrackingLocationResponse & Record<string, any>,
      expectedBookingId: string,
      source: 'WS' | 'REST' = 'WS',
    ) => {
      if (expectedBookingId !== activeBookingIdRef.current) return;
      // Cross-booking guard: a frame that names another booking is dropped.
      if (payload.bookingId && payload.bookingId !== expectedBookingId) return;
      if (RELIABILITY_ENABLED && payload.assignmentWorkerId && expectedWorkerRef.current &&
          payload.assignmentWorkerId !== expectedWorkerRef.current) {
        diagnosticsRef.current.rejectedReassignmentFrames += 1;
        return;
      }
      if (RELIABILITY_ENABLED && !acceptsAssignmentVersion(payload.assignmentVersion, lastAssignmentVersionRef.current)) {
        diagnosticsRef.current.rejectedReassignmentFrames += 1;
        return;
      }
      if (RELIABILITY_ENABLED && payload.trackingActive === false &&
          ['ACCEPTED', 'CONFIRMED', 'SEARCHING'].includes(payload.status ?? '')) return;
      if (
        payload.status === 'TRACKING_ENDED' ||
        payload.status === 'ARRIVED' ||
        payload.type === 'WORKER_ARRIVED' ||
        payload.type === 'BOOKING_TRACKING_STOPPED' ||
        payload.trackingActive === false
      ) {
        endTracking();
        return;
      }
      // Honor explicit server stale warnings from both core (:8080) and tracking-service (:8082) immediately
      // without letting old coordinates overwrite state or waiting for the 30s local staleness timer.
      const isStaleWarning =
        payload.type === 'TRACKING_STALE_WARNING' ||
        payload.status === 'STALE_WARNING' ||
        payload.status === 'STALE' ||
        payload.trackingStatus === 'STALE_WARNING' ||
        payload.trackingStatus === 'STALE' ||
        (payload.stale === true && (payload.deviceGpsState === 'GPS_DISABLED' || payload.deviceGpsState === 'PERMISSION_DENIED'));
      if (isStaleWarning) {
        diagnosticsRef.current.staleWarningsReceived += 1;
        setIsGpsStale(true);
        const nextDeviceState =
          payload.deviceGpsState === 'OK' ||
          payload.deviceGpsState === 'PERMISSION_DENIED' ||
          payload.deviceGpsState === 'GPS_DISABLED' ||
          payload.deviceGpsState === 'UNKNOWN'
            ? payload.deviceGpsState
            : null;
        if (nextDeviceState) {
          setServerSnapshot((prev) => prev
            ? {
                ...prev,
                deviceGpsState: nextDeviceState,
                phase: nextDeviceState === 'PERMISSION_DENIED'
                  ? 'GPS_PERMISSION_DENIED'
                  : nextDeviceState === 'GPS_DISABLED'
                    ? 'LOCATION_UNAVAILABLE'
                    : prev.phase,
              }
            : prev);
        }
        return;
      }
      const latitude = payload.latitude ?? payload.lat;
      const longitude = payload.longitude ?? payload.lng;
      if (payload.found === false || !isValidCoordinate(latitude ?? NaN, longitude ?? NaN)) return;

      if (RELIABILITY_ENABLED && (!trackingActiveRef.current || !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          !acceptsSequence(payload.sequenceNumber, lastSequenceRef.current))) {
        diagnosticsRef.current.rejectedDuplicateFrames += 1;
        return;
      }
      const rawTimestamp = RELIABILITY_ENABLED ? payload.timestamp :
        payload.timestamp ?? payload.serverTimestamp ?? payload.updatedAt;
      const parsedTimestamp = parseLocationTimestamp(rawTimestamp);
      // Reject frames without an authoritative timestamp from device or server — never substitute Date.now() for GPS
      if (parsedTimestamp === null || !Number.isFinite(parsedTimestamp) || parsedTimestamp <= 0) return;
      const timestamp = parsedTimestamp;

      // Validate sequence number without mutating lastSequenceRef until ALL checks succeed
      const incomingSeq =
        typeof payload.sequenceNumber === 'number' && Number.isFinite(payload.sequenceNumber)
          ? payload.sequenceNumber
          : null;
      if (incomingSeq !== null && lastSequenceRef.current !== null && incomingSeq <= lastSequenceRef.current) {
        diagnosticsRef.current.rejectedDuplicateFrames += 1;
        return;
      }

      // Out-of-order / replayed / future-dated frames never overwrite a newer position.
      if (!isAcceptableLocationTimestamp(timestamp, lastUpdateRef.current)) {
        diagnosticsRef.current.rejectedDuplicateFrames += 1;
        return;
      }

      const previous = partnerRef.current;
      // Physically impossible jumps (GPS teleport) are discarded.
      if (
        previous &&
        lastUpdateRef.current !== null &&
        !isSensibleGpsJump(previous.lat, previous.lng, latitude!, longitude!, timestamp - lastUpdateRef.current)
      ) {
        return;
      }

      const now = Date.now();
      let effectiveReceivedAt = now;
      if (source === 'REST') {
        const serverResponseMs =
          typeof payload.responseServerTimeMs === 'number' && Number.isFinite(payload.responseServerTimeMs)
            ? payload.responseServerTimeMs
            : null;
        const authoritativeServerTs = parseLocationTimestamp(payload.serverTimestamp);
        let restAgeMs: number | null = null;
        if (serverResponseMs !== null && authoritativeServerTs !== null) {
          restAgeMs = Math.max(0, serverResponseMs - authoritativeServerTs);
        } else if (typeof payload.ageSeconds === 'number' && Number.isFinite(payload.ageSeconds)) {
          restAgeMs = Math.max(0, payload.ageSeconds * 1000);
        } else if (
          serverSnapshotRef.current &&
          serverSnapshotRef.current.bookingId === expectedBookingId &&
          typeof serverSnapshotRef.current.lastUpdateAgeSeconds === 'number' &&
          Number.isFinite(serverSnapshotRef.current.lastUpdateAgeSeconds)
        ) {
          restAgeMs = Math.max(0, serverSnapshotRef.current.lastUpdateAgeSeconds * 1000);
        } else if (authoritativeServerTs !== null && authoritativeServerTs <= now + 5000) {
          restAgeMs = Math.max(0, now - authoritativeServerTs);
        }
        if (restAgeMs !== null) {
          effectiveReceivedAt = now - restAgeMs;
        }
      }
      if (RELIABILITY_ENABLED) {
        // A delayed upload must retain its age even if it just arrived over STOMP.
        const receipt = parseLocationTimestamp(payload.serverTimestamp);
        if (receipt !== null) {
          if (timestamp > receipt + 5000) return;
          effectiveReceivedAt -= Math.max(0, receipt - timestamp);
        }
      }
      const frameStale = payload.stale === true || isLocationStale(effectiveReceivedAt, now, GPS_STALE_MS);
      if (frameStale) diagnosticsRef.current.rejectedStaleFrames += 1;

      if (typeof payload.recommendedPollIntervalMs === 'number' && Number.isFinite(payload.recommendedPollIntervalMs)) {
        serverPollIntervalHintRef.current = Math.max(3000, Math.min(7000, Math.round(payload.recommendedPollIntervalMs)));
      }
      if (typeof payload.recommendedAnimationMs === 'number' && Number.isFinite(payload.recommendedAnimationMs)) {
        setRecommendedAnimationMs(Math.max(600, Math.min(1000, Math.round(payload.recommendedAnimationMs))));
      }
      if (RELIABILITY_ENABLED && typeof payload.assignmentVersion === 'string' && payload.assignmentVersion.trim()) {
        lastAssignmentVersionRef.current = payload.assignmentVersion;
      }
      const latencyOrigin = parseLocationTimestamp(payload.serverTimestamp) ?? timestamp;
      if (Number.isFinite(latencyOrigin) && now >= latencyOrigin && now - latencyOrigin < 300_000) {
        diagnosticsRef.current.lastGpsToCustomerLatencyMs = Math.round(now - latencyOrigin);
      }

      // The genuine device heading while moving. A stationary phone reports 0 / -1 and noisy fixes imply random
      // directions, so in those cases the last bearing is held: the marker never spins or snaps north.
      const bearing = resolvePartnerBearing({
        heading: payload.heading ?? payload.bearing,
        speedMps: payload.speed ?? payload.speedMetersPerSecond,
        previous,
        next: { lat: latitude!, lng: longitude! },
      });
      const rawSpeed = payload.speed ?? payload.speedMetersPerSecond;
      const validSpeed =
        typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed >= 0
          ? rawSpeed
          : null;
      const next: PartnerCoordinate = {
        lat: latitude!,
        lng: longitude!,
        bearing,
        speedMps: validSpeed,
      };

      if (incomingSeq !== null) {
        lastSequenceRef.current = incomingSeq;
      }
      if (!partnerRef.current) {
        console.log(`[LiveRoute] booking ${expectedBookingId}: first partner location received via ${source}`);
      }
      partnerRef.current = next;
      lastUpdateRef.current = timestamp;
      lastReceivedRef.current = effectiveReceivedAt;
      if (RELIABILITY_ENABLED && source === 'WS' && !frameStale) lastSocketLocationAtRef.current = now;
      if (FILTER_MARKER) {
        if (frameStale) filter.reset();
        const filtered = filter.update(next, timestamp, payload.accuracy, validSpeed);
        setMarker({ ...filtered, speedMps: validSpeed });
      }
      if (RELIABILITY_ENABLED && source === 'REST' && clientRef.current?.connected &&
          watchdog.shouldRestart(now, lastSocketLocationAtRef.current, !frameStale)) {
        // Let STOMP's existing reconnect loop rebuild subscriptions on a new transport.
        clientRef.current.forceDisconnect();
      }
      setPartnerPos(next);
      setHasPartnerLocation(true);
      setLastUpdateTimestamp(effectiveReceivedAt);
      setIsGpsStale(frameStale);
      if (!frameStale) {
        setServerSnapshot((prev) => (
          prev && (
            prev.deviceGpsState === 'GPS_DISABLED' ||
            prev.deviceGpsState === 'PERMISSION_DENIED' ||
            prev.phase === 'LOCATION_UNAVAILABLE' ||
            prev.phase === 'GPS_PERMISSION_DENIED'
          )
            ? { ...prev, deviceGpsState: 'OK', phase: 'PARTNER_EN_ROUTE', live: true }
            : prev
        ));
      }

      if (RELIABILITY_ENABLED && frameStale) return;

      // Promptly retry an initial route only when failure was due to missing worker location.
      // Do NOT clear retry backoff for auth, rate-limit, or configuration errors.
      if (!policyRef.current.hasRoute) {
        const currentFailure = routeFailureRef.current;
        const canRetryNow =
          !currentFailure ||
          currentFailure.code === 'WORKER_LOCATION_UNAVAILABLE' ||
          currentFailure.code === 'WORKER_LOCATION_STALE';
        if (canRetryNow) {
          policyRef.current.retryNotBefore = null;
          failuresRef.current = 0;
        }
      }

      // Off-route detection against the current road polyline with windowed progress tracking.
      const currentRoute = routeRef.current;
      if (currentRoute) {
        const progress = projectOntoRoute(
          { latitude: next.lat, longitude: next.lng },
          currentRoute.polylineCoordinates,
          lastSegmentIndexRef.current,
          ROUTE_POLICY.OFF_ROUTE_METERS,
        );
        if (progress) {
          lastSegmentIndexRef.current = progress.segmentIndex;
          policyRef.current.offRouteStrikes = nextOffRouteStrikes(
            policyRef.current.offRouteStrikes,
            progress.distanceFromRouteMeters,
          );
        }
      }
      evaluateRoute();
    },
    [endTracking, evaluateRoute, filter, watchdog],
  );

  // ───────────────────────── reset when the booking changes ─────────────────────────

  useEffect(() => {
    cancelRouteWork();
    policyRef.current = initialRoutePolicyState();
    failuresRef.current = 0;
    routeLogRef.current = '';
    authBlockedRef.current = false;
    watchdog.reset();
    partnerRef.current = null;
    routeRef.current = null;
    lastUpdateRef.current = null;
    lastReceivedRef.current = null;
    lastSequenceRef.current = null;
    lastAssignmentVersionRef.current = null;
    serverPollIntervalHintRef.current = null;
    lastSegmentIndexRef.current = 0;
    lastSocketLocationAtRef.current = null;
    lastPollStartedRef.current = null;
    diagnosticsRef.current = createTrackingDiagnostics();
    hadConnectedOnceRef.current = false;
    setRecommendedAnimationMs(null);
    setServerSnapshot(null);
    setPartnerPos(null);
    filter.reset();
    setMarker(null);
    setHasPartnerLocation(false);
    setRoute(null);
    setRouteFailure(null);
    setTrackingEnded(false);
    setLastUpdateTimestamp(null);
    setIsGpsStale(false);
    setTrackingError(null);
  }, [bookingId, cancelRouteWork, filter, watchdog]);

  // Reset stale partner coordinates & polyline if the booking returns to SEARCHING or is reassigned.
  useEffect(() => {
    if (!bookingId) return;
    if (status === 'SEARCHING' || status === 'WORKER_NOT_FOUND') {
      partnerRef.current = null;
      routeRef.current = null;
      lastUpdateRef.current = null;
      lastReceivedRef.current = null;
      lastSequenceRef.current = null;
      lastAssignmentVersionRef.current = null;
      if (RELIABILITY_ENABLED) {
        lastSocketLocationAtRef.current = null;
        lastPollStartedRef.current = null;
        authBlockedRef.current = false;
        setTrackingError(null);
        cancelRouteWork();
      }
      lastSegmentIndexRef.current = 0;
      policyRef.current = initialRoutePolicyState();
      setPartnerPos(null);
      filter.reset();
      setMarker(null);
      setHasPartnerLocation(false);
      setRoute(null);
      setRouteFailure(null);
      setLastUpdateTimestamp(null);
      setIsGpsStale(false);
    }
  }, [bookingId, status, cancelRouteWork, filter]);

  const previousWorkerIdRef = useRef<string | null | undefined>(workerId);
  useEffect(() => {
    const prev = previousWorkerIdRef.current;
    previousWorkerIdRef.current = workerId;
    if (prev && (workerId || RELIABILITY_ENABLED) && prev !== workerId) {
      // Reassigned directly from one worker to another: drop old partner's marker, route & sequence floor.
      cancelRouteWork();
      partnerRef.current = null;
      routeRef.current = null;
      lastUpdateRef.current = null;
      lastReceivedRef.current = null;
      lastSequenceRef.current = null;
      lastAssignmentVersionRef.current = null;
      if (RELIABILITY_ENABLED) {
        lastSocketLocationAtRef.current = null;
        lastPollStartedRef.current = null;
        authBlockedRef.current = false;
        setTrackingError(null);
        cancelRouteWork();
      }
      lastSegmentIndexRef.current = 0;
      policyRef.current = initialRoutePolicyState();
      setPartnerPos(null);
      filter.reset();
      setMarker(null);
      setHasPartnerLocation(false);
      setRoute(null);
      setRouteFailure(null);
      setLastUpdateTimestamp(null);
      setIsGpsStale(false);
    }
  }, [workerId, cancelRouteWork, filter]);

  // ───────────────────────── booking status -> tracking lifecycle ─────────────────────────

  useEffect(() => {
    if (!bookingId) return;
    const unsubscribe = trackingLifecycleManager.subscribe(bookingId, (event) => {
      if (
        event.type === 'WORKER_ARRIVED' ||
        event.type === 'BOOKING_TRACKING_STOPPED' ||
        event.type === 'SERVICE_STARTED' ||
        event.type === 'SERVICE_COMPLETED' ||
        event.type === 'BOOKING_CANCELLED' ||
        event.trackingActive === false
      ) {
        endTracking();
      }
    });
    return unsubscribe;
  }, [bookingId, endTracking]);

  useEffect(() => {
    if (!bookingId) return;
    if (status === 'ARRIVED') {
      trackingLifecycleManager.markArrived(bookingId);
      endTracking();
    } else if (status === 'IN_PROGRESS' || status === 'COMPLETED' || status === 'CANCELLED') {
      trackingLifecycleManager.stopTracking(bookingId, status);
      endTracking();
      if (status === 'COMPLETED' || status === 'CANCELLED') {
        // Stop exposing the worker's location once the booking is over.
        partnerRef.current = null;
        routeRef.current = null;
        setPartnerPos(null);
        filter.reset();
        setMarker(null);
        setHasPartnerLocation(false);
        setRoute(null);
        setRouteFailure(null);
      }
    } else if (status === 'ON_THE_WAY' || status === 'ACCEPTED' || status === 'CONFIRMED') {
      if (trackingLifecycleManager.getState(bookingId) !== 'ARRIVED') {
        setTrackingEnded(false);
        // A status change may make a previously fatal route answer valid again.
        policyRef.current.fatal = false;
        failuresRef.current = 0;
      }
    }
  }, [bookingId, status, endTracking, filter]);

  // Arrived / in-progress: the road route and any ETA are obsolete (the worker marker stays frozen).
  useEffect(() => {
    if (!trackingActive) {
      routeRef.current = null;
      setRoute(null);
      setRouteFailure(null);
      policyRef.current = initialRoutePolicyState();
      cancelRouteWork();
    }
  }, [trackingActive, cancelRouteWork]);

  // ───────────────────────── GPS staleness ─────────────────────────

  useEffect(() => {
    if (!trackingActive) {
      setIsGpsStale(false);
      return;
    }
    const firstFixStart = RELIABILITY_ENABLED && status === 'ON_THE_WAY' ? Date.now() : null;
    const timer = setInterval(() => {
      const now = Date.now();
      const anchor = lastReceivedRef.current ?? firstFixStart;
      setIsGpsStale(anchor !== null && isLocationStale(anchor, now, GPS_STALE_MS));
      setNowMs(now);
    }, 5000);
    return () => clearInterval(timer);
  }, [trackingActive, status, workerId, bookingId]);

  // ───────────────────────── server tracking phase (why location may be missing) ─────────────────────────

  const snapshotSocketConnected = RELIABILITY_ENABLED && socketConnected;

  useEffect(() => {
    if (!bookingId || !trackingActive) {
      setServerSnapshot(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    let inFlight = false;
    const load = async () => {
      if (inFlight || appStateRef.current !== 'active') return;
      inFlight = true;
      try {
      const snap = await trackingApi.getTrackingSnapshot(bookingId, controller.signal);
      if (!cancelled && snap && snap.bookingId === bookingId) {
        setServerSnapshot(snap);
        if (RELIABILITY_ENABLED && snap.bookingStatus && isTerminalForTravel(snap.bookingStatus) &&
            trackingActiveRef.current) {
          endTracking();
          onBookingEventRef.current?.({ bookingId, status: snap.bookingStatus });
        }
      }
      } finally { inFlight = false; }
    };
    void load();
    if (!allowPeriodicPolling) {
      return () => {
        cancelled = true;
        controller.abort();
      };
    }
    const timer = setInterval(() => {
      if (appStateRef.current !== 'active') return;
      if (!RELIABILITY_ENABLED || !snapshotSocketConnected ||
          lastSocketLocationAtRef.current === null || Date.now() - lastSocketLocationAtRef.current >= 8000) {
        void load();
      }
    }, RELIABILITY_ENABLED ? 10000 : SNAPSHOT_POLL_MS);
    const healthyTimer = RELIABILITY_ENABLED ? setInterval(() => {
      if (appStateRef.current !== 'active') return;
      if (snapshotSocketConnected && lastSocketLocationAtRef.current !== null &&
          Date.now() - lastSocketLocationAtRef.current < 8000) void load();
    }, SNAPSHOT_POLL_MS) : null;
    return () => {
      cancelled = true;
      controller.abort();
      clearInterval(timer);
      if (healthyTimer !== null) clearInterval(healthyTimer);
    };
  }, [bookingId, trackingActive, endTracking, snapshotSocketConnected, allowPeriodicPolling]);

  // ───────────────────────── single shared STOMP connection ─────────────────────────

  const subscribeTracking = useCallback((client: Client, id: string) => {
    if (trackingSubRef.current.length > 0) return;
    const sub1 = client.subscribe(`/topic/tracking/${id}`, (message) => {
      handleFrameRef.current(message.body, id);
    });
    trackingSubRef.current = [sub1];
  }, []);

  const handleFrame = useCallback(
    (body: string, id: string) => {
      if (id !== activeBookingIdRef.current) return;
      let event: Record<string, any>;
      try {
        event = JSON.parse(body);
      } catch (error) {
        console.warn('[LiveTracking] Ignored malformed frame:', error);
        return;
      }
      if (!event || typeof event !== 'object') return;
      if (event.bookingId && event.bookingId !== id) return; // another booking's frame

      if (
        event.type === 'BOOKING_TRACKING_RESET' ||
        event.type === 'PARTNER_REASSIGNED' ||
        event.status === 'REASSIGNING'
      ) {
        lastAssignmentVersionRef.current = null;
        lastSequenceRef.current = null;
        onBookingEventRef.current?.(event);
        return;
      }
      if (RELIABILITY_ENABLED && event.assignmentWorkerId && expectedWorkerRef.current &&
          event.assignmentWorkerId !== expectedWorkerRef.current) return;
      if (RELIABILITY_ENABLED && event.type === 'BOOKING_STATE_REFRESH') {
        if (watchdog.acceptRefresh(event.eventId)) onBookingEventRef.current?.(event);
        return;
      }
      if (RELIABILITY_ENABLED && event.trackingActive === false &&
          ['ACCEPTED', 'CONFIRMED', 'SEARCHING'].includes(event.status)) return;
      trackingLifecycleManager.processRemoteEvent(id, event);

      if (
        event.type === 'TRACKING_STALE_WARNING' ||
        event.status === 'STALE_WARNING' ||
        event.status === 'STALE' ||
        event.trackingStatus === 'STALE_WARNING' ||
        event.trackingStatus === 'STALE'
      ) {
        if (trackingActiveRef.current) applyLocation(event, id, 'WS');
        return;
      }
      const hasCoords = isValidCoordinate(
        event.latitude ?? event.lat ?? NaN,
        event.longitude ?? event.lng ?? NaN,
      );
      const isLocationFrame = hasCoords && (!event.type || event.type === 'WORKER_LOCATION_UPDATED');
      if (isLocationFrame) {
        if (!RELIABILITY_ENABLED) lastSocketLocationAtRef.current = Date.now();
        if (trackingActiveRef.current) applyLocation(event, id, 'WS');
        return;
      }
      applyLocation(event, id, 'WS'); // stop-type frames end tracking
      onBookingEventRef.current?.(event);
    },
    [applyLocation, watchdog],
  );
  useEffect(() => {
    handleFrameRef.current = handleFrame;
  }, [handleFrame]);

  useEffect(() => {
    if (!socketWanted || !bookingId) return;
    let cancelled = false;
    const id = bookingId;

    setConnectionStatus('CONNECTING');
    setTrackingError(null);

    const client = new Client({
      brokerURL: TRACKING_WS_URL,
      connectionTimeout: RELIABILITY_ENABLED ? 8000 : 0,
      reconnectDelay: 1000,
      reconnectTimeMode: ReconnectionTimeMode.EXPONENTIAL,
      maxReconnectDelay: 30000,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      // Fresh credentials on EVERY (re)connect, so an expired token is never replayed after a network drop.
      beforeConnect: async (c) => {
        try {
          const headers = await getAuthHeaders(true, id);
          if (cancelled) return;
          c.connectHeaders = headers;
        } catch (err) {
          if (cancelled) return;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            authBlockedRef.current = true;
            setSocketConnected(false);
            setConnectionStatus('AUTH_ERROR');
            setTrackingError('This booking cannot be tracked from this phone.');
            void c.deactivate();
            return;
          }
          throw err;
        }
      },
      onConnect: () => {
        if (cancelled) return;
        watchdog.connected(Date.now());
        if (hadConnectedOnceRef.current) {
          diagnosticsRef.current.wsRecoveries += 1;
        }
        hadConnectedOnceRef.current = true;
        if (RELIABILITY_ENABLED) {
          lastSocketLocationAtRef.current = null;
          onBookingEventRef.current?.({ type: 'BOOKING_STATE_REFRESH', bookingId: id });
        }
        setSocketConnected(true);
        setConnectionStatus('CONNECTED');
        setTrackingError(null);
        // stompjs drops subscriptions on reconnect: rebuild them from scratch (no duplicates).
        trackingSubRef.current.forEach((s) => {
          try { s.unsubscribe(); } catch {}
        });
        trackingSubRef.current = [];
        bookingSubRef.current.forEach((s) => {
          try { s.unsubscribe(); } catch {}
        });
        bookingSubRef.current = [
          client.subscribe(`/topic/booking/${id}`, (m) => handleFrameRef.current(m.body, id)),
        ];
        if (trackingActiveRef.current) subscribeTracking(client, id);
        // Fill the gap left by the disconnect without waiting for the worker's next ping.
        void refreshLocationRef.current();
      },
      onDisconnect: () => {
        if (cancelled) return;
        watchdog.disconnected();
        diagnosticsRef.current.wsDisconnects += 1;
        setSocketConnected(false);
        setConnectionStatus('DISCONNECTED');
      },
      onWebSocketClose: () => {
        if (cancelled) return;
        watchdog.disconnected();
        diagnosticsRef.current.wsDisconnects += 1;
        trackingSubRef.current = [];
        bookingSubRef.current = [];
        setSocketConnected(false);
        if (!cancelled) setConnectionStatus('DISCONNECTED');
      },
      onWebSocketError: () => {
        if (cancelled) return;
        setSocketConnected(false);
        if (!cancelled) setConnectionStatus('DISCONNECTED');
      },
      onStompError: (frame) => {
        if (cancelled) return;
        const detail = frame.headers.message || 'Tracking service rejected the connection.';
        setSocketConnected(false);
        if (/401|403|unauthori[sz]ed|forbidden|expired|verified sign-in|not authorized/i.test(detail)) {
          setConnectionStatus('AUTH_ERROR');
          setTrackingError('This booking cannot be tracked from this phone.');
          authBlockedRef.current = true;
          void client.deactivate();
        } else {
          setConnectionStatus('DISCONNECTED');
          setTrackingError(detail);
        }
      },
    });
    clientRef.current = client;
    client.activate();

    return () => {
      cancelled = true;
      trackingSubRef.current.forEach((s) => {
        try { s.unsubscribe(); } catch {}
      });
      trackingSubRef.current = [];
      bookingSubRef.current.forEach((s) => {
        try { s.unsubscribe(); } catch {}
      });
      bookingSubRef.current = [];
      if (clientRef.current === client) clientRef.current = null;
      setSocketConnected(false);
      setConnectionStatus('DISCONNECTED');
      void client.deactivate();
    };
  }, [socketWanted, bookingId, socketWorker, subscribeTracking, watchdog]);

  // Location subscription follows the travel stage on the SAME connection: it is dropped on arrival and
  // never exists in any other stage, so the customer stops receiving the worker's position.
  useEffect(() => {
    const client = clientRef.current;
    if (!client || !socketConnected || !bookingId) return;
    if (trackingActive) {
      subscribeTracking(client, bookingId);
    } else if (trackingSubRef.current.length > 0) {
      trackingSubRef.current.forEach((s) => {
        try { s.unsubscribe(); } catch {}
      });
      trackingSubRef.current = [];
    }
  }, [trackingActive, socketConnected, bookingId, subscribeTracking]);

  // ───────────────────────── HTTP snapshot / limited fallback ─────────────────────────

  const refreshLocation = useCallback(async () => {
    const id = activeBookingIdRef.current;
    if (!id || !trackingActiveRef.current || pollInFlightRef.current || authBlockedRef.current) return;
    if (Date.now() < restRetryAfterUntilRef.current) return;
    pollInFlightRef.current = true;
    lastPollStartedRef.current = Date.now();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    try {
      const location = await trackingApi.getLatestLocation(id, controller.signal);
      if (!controller.signal.aborted) {
        restFailuresRef.current = 0;
        restRetryAfterUntilRef.current = 0;
        applyLocation(location as any, id, 'REST');
      }
    } catch (error) {
      if (!controller.signal.aborted && id === activeBookingIdRef.current &&
          !(error instanceof Error && error.name === 'AbortError')) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          authBlockedRef.current = true;
          setConnectionStatus('AUTH_ERROR');
          setTrackingError('This booking cannot be tracked from this phone.');
          void clientRef.current?.deactivate();
        } else {
          restFailuresRef.current += 1;
          const retrySec =
            error instanceof ApiError && typeof error.retryAfterSeconds === 'number'
              ? error.retryAfterSeconds
              : undefined;
          const baseExp = Math.min(30_000, 3_000 * 2 ** Math.min(restFailuresRef.current - 1, 4));
          const jitter = Math.round(Math.random() * Math.min(2000, baseExp * 0.2));
          const waitMs = retrySec ? Math.max(retrySec * 1000, baseExp) : baseExp + jitter;
          restRetryAfterUntilRef.current = Date.now() + waitMs;
        }
      }
    } finally {
      if (pollAbortRef.current === controller) {
        pollAbortRef.current = null;
        pollInFlightRef.current = false;
      }
    }
  }, [applyLocation]);
  useEffect(() => {
    refreshLocationRef.current = refreshLocation;
  }, [refreshLocation]);

  // ───────────────────────── periodic location & route sync ─────────────────────────
  // Transport policy (EXPO_PUBLIC_TRACKING_TRANSPORT = polling | websocket | hybrid):
  // - polling: no WebSocket; adaptive REST polling (5-10s active trip, 15-30s stationary).
  // - websocket: STOMP primary with initial/reconnect/resume REST recovery only.
  // - hybrid (default): STOMP primary + adaptive REST fallback when disconnected or silent.
  useEffect(() => {
    if (!trackingActive) return;
    if (!allowPeriodicPolling) {
      void refreshLocation();
      return () => {
        pollAbortRef.current?.abort();
      };
    }
    if (RELIABILITY_ENABLED && TRACKING_TRANSPORT !== 'polling') {
      const recover = () => {
        if (appStateRef.current !== 'active') return;
        const stale = lastReceivedRef.current !== null &&
          isLocationStale(lastReceivedRef.current, Date.now(), GPS_STALE_MS);
        const hint = serverPollIntervalHintRef.current;
        const isStationary =
          Boolean(partnerRef.current) &&
          ((partnerRef.current?.speedMps ?? 0) < 0.7 || stale);
        const adaptiveDefault = isStationary ? 18_000 : pollIntervalMs;
        const recoveryInterval = Math.min(hint ?? adaptiveDefault, Math.max(pollIntervalMs, adaptiveDefault));
        if (needsLocationRecovery(Date.now(), lastSocketLocationAtRef.current,
            lastPollStartedRef.current, socketConnected, Boolean(partnerRef.current), stale,
            recoveryInterval)) {
          diagnosticsRef.current.restFallbackActivations += 1;
          void refreshLocation();
        }
      };
      recover();
      const watchdog = setInterval(recover, 1000);
      return () => clearInterval(watchdog);
    }
    void refreshLocation();
    const isStationary =
      Boolean(partnerRef.current) &&
      ((partnerRef.current?.speedMps ?? 0) < 0.7 || isGpsStale);
    const adaptiveInterval = isStationary
      ? Math.max(15_000, Math.min(30_000, pollIntervalMs * 2))
      : Math.max(5_000, Math.min(10_000, pollIntervalMs));
    const timer = setInterval(() => {
      if (appStateRef.current !== 'active') return;
      if (TRACKING_TRANSPORT === 'polling') {
        void refreshLocation();
        return;
      }
      const now = Date.now();
      const socketSilent =
        lastSocketLocationAtRef.current === null || now - lastSocketLocationAtRef.current > 12_000;
      if (!socketConnected || socketSilent || !partnerRef.current || isGpsStale) {
        void refreshLocation();
      }
    }, adaptiveInterval);
    return () => {
      clearInterval(timer);
      pollAbortRef.current?.abort();
    };
  }, [trackingActive, socketConnected, isGpsStale, refreshLocation, pollIntervalMs, allowPeriodicPolling]);

  useEffect(() => {
    if (!RELIABILITY_ENABLED) return;
    return () => {
      pollAbortRef.current?.abort();
      pollAbortRef.current = null;
      pollInFlightRef.current = false;
    };
  }, [bookingId, trackingActive, workerId]);

  // Re-evaluate the route on a 7-second timer (updates ETA and route while moving or stationary).
  useEffect(() => {
    if (!trackingActive) return;
    evaluateRoute();
    const timer = setInterval(evaluateRoute, 7000);
    return () => clearInterval(timer);
  }, [trackingActive, evaluateRoute]);

  // Customer app returns to the foreground: refresh immediately and make sure the socket is back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      appStateRef.current = state;
      if (state !== 'active') {
        pollAbortRef.current?.abort();
        return;
      }
      restRetryAfterUntilRef.current = 0;
      const client = clientRef.current;
      if (allowWebSocket && client && !client.active && !authBlockedRef.current) client.activate();
      if (trackingActiveRef.current) {
        void refreshLocationRef.current();
        evaluateRoute();
      }
    });
    return () => sub.remove();
  }, [evaluateRoute, allowWebSocket]);

  useEffect(
    () => () => {
      routeAbortRef.current?.abort();
      pollAbortRef.current?.abort();
      trackingSubRef.current.forEach((s) => {
        try { s.unsubscribe(); } catch {}
      });
      trackingSubRef.current = [];
      bookingSubRef.current.forEach((s) => {
        try { s.unsubscribe(); } catch {}
      });
      bookingSubRef.current = [];
      if (clientRef.current) void clientRef.current.deactivate();
    },
    [],
  );

  // ───────────────────────── derived, display-only values ─────────────────────────

  // Keep the complete provider route for ETA/off-route analysis. Only the drawn blue line is trimmed as
  // fresh accepted worker GPS moves along the road. The sticky segment index stops a looped or
  // self-crossing road from snapping the worker onto a later stretch.
  const routeCoordinates = useMemo<LatLngCoordinate[]>(() => {
    if (!trackingActive || !route) return [];
    if (!partnerPos || isGpsStale) return route.polylineCoordinates;
    const sliced = sliceRemainingRoute(
      route.polylineCoordinates,
      { latitude: partnerPos.lat, longitude: partnerPos.lng },
      lastSegmentIndexRef.current,
      ROUTE_POLICY.OFF_ROUTE_METERS,
    );
    if (sliced.progress) {
      lastSegmentIndexRef.current = sliced.progress.segmentIndex;
    }
    return sliced.remainingPolyline;
  }, [trackingActive, route, partnerPos, isGpsStale]);

  const remaining = useMemo(() => {
    if (!trackingActive || !route || !partnerPos) return null;
    return computeRemaining(
      { polyline: route.polylineCoordinates, distanceMeters: route.distanceMeters, durationSeconds: route.durationSeconds },
      { latitude: partnerPos.lat, longitude: partnerPos.lng },
      ROUTE_POLICY.OFF_ROUTE_METERS,
      lastSegmentIndexRef.current,
    );
  }, [trackingActive, route, partnerPos]);

  // A route that keeps failing to refresh or is explicitly marked stale/unavailable stops supporting an ETA.
  const routeTooOldForEta = Boolean(
    route && (
      route.etaAvailable === false ||
      route.etaStale === true ||
      (RELIABILITY_ENABLED && (route.stale || isGpsStale || routeFailure)) ||
      (routeFailure && nowMs - route.calculatedAtMs > ROUTE_POLICY.ETA_MAX_AGE_MS)
    ),
  );

  const etaSeconds = remaining?.status === 'ON_ROUTE' && !routeTooOldForEta ? remaining.remainingSeconds : null;
  const remainingMeters = remaining?.status === 'ON_ROUTE' && !routeTooOldForEta ? remaining.remainingMeters : null;
  const rerouting = remaining?.status === 'OFF_ROUTE';

  let distanceText = '';
  let etaText = '';
  if (status === 'COMPLETED') {
    distanceText = 'Arrived at destination';
    etaText = 'Service completed';
  } else if (status === 'CANCELLED') {
    distanceText = 'Booking cancelled';
    etaText = 'Cancelled';
  } else if (status === 'ARRIVED') {
    distanceText = 'Partner arrived';
    etaText = 'At your doorstep';
  } else if (status === 'IN_PROGRESS') {
    distanceText = 'Partner on site';
    etaText = 'Service in progress';
  } else if (status === 'ACCEPTED' || status === 'ON_THE_WAY' || status === 'CONFIRMED') {
    const phase = serverSnapshot?.phase;
    if (phase === 'GPS_PERMISSION_DENIED' && (!hasPartnerLocation || isGpsStale)) {
      distanceText = "Partner's location sharing is turned off";
      etaText = 'ETA unavailable';
    } else if (phase === 'LOCATION_UNAVAILABLE' && serverSnapshot?.deviceGpsState === 'GPS_DISABLED' && (!hasPartnerLocation || isGpsStale)) {
      distanceText = "Partner's GPS is switched off";
      etaText = 'ETA unavailable';
    } else if (!hasPartnerLocation || !partnerPos) {
      distanceText = isGpsStale ? 'Waiting for a fresh GPS signal' :
        status === 'ON_THE_WAY' ? 'Waiting for partner location' : 'Partner will start the trip soon';
      etaText = 'ETA unavailable';
    } else if (isGpsStale) {
      distanceText = 'Location updates paused';
      etaText = 'Waiting for partner location';
    } else if (etaSeconds !== null && remainingMeters !== null) {
      distanceText = `${formatDistance(remainingMeters)} away`;
      etaText = formatDuration(Math.max(60, etaSeconds)); // never "0 mins" while still travelling
    } else if (rerouting) {
      distanceText = 'Updating route…';
      etaText = 'Rerouting…';
    } else if (routeLoading && !route) {
      distanceText = 'Calculating route…';
      etaText = 'Calculating ETA…';
    } else {
      // No real route: say so. Never substitute an invented distance or ETA.
      distanceText = 'Route unavailable';
      etaText = 'ETA unavailable';
    }
  }

  // One customer-facing sentence explaining why the road line / ETA may be missing (or null if all is well).
  const failureNotice =
    routeFailure && !(route && !routeFailure.fatal && routeFailure.code.startsWith('WORKER_LOCATION'))
      ? (route?.staleNotice || routeFailure.message)
      : (route?.stale ? route.staleNotice : null);
  const trackingStatusLabel = formatTrackingStatusLabel({
    connectionStatus,
    isTravelActive: trackingActive,
    hasPartnerLocation,
    isGpsStale,
    lastUpdateTimestamp,
    nowMs,
  });
  const routeNotice: string | null =
    !trackingActive || status === 'ARRIVED'
      ? null
      : (failureNotice ??
        gpsRouteNotice({
          status,
          hasPartnerLocation,
          isGpsStale,
          phase: serverSnapshot?.phase,
          deviceGpsState: serverSnapshot?.deviceGpsState,
        }) ??
        (rerouting ? 'Your partner took a different road. Updating the route…' : null));

  return {
    partnerPos: FILTER_MARKER ? marker : partnerPos,
    hasPartnerLocation,
    isLiveConnected: socketConnected && trackingActive,
    connectionStatus,
    trackingStatusLabel,
    recommendedAnimationMs,
    diagnostics: diagnosticsRef.current,
    trackingError,
    routeCoordinates,
    route,
    routeLoading,
    routeFailure,
    routeNotice,
    rerouting,
    distanceText,
    etaText,
    etaSeconds,
    remainingMeters,
    isGpsStale,
    /** Local receipt time of the last accepted frame (this phone's clock). */
    lastUpdateTimestamp,
    /** Server tracking phase / device state / partner card (null until loaded). */
    serverSnapshot,
    trackingEnded,
    refreshLocation,
  };
}
