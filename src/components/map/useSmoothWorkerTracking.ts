/**
 * useSmoothWorkerTracking.ts
 *
 * Smoothly interpolates ONLY between genuine accepted backend GPS fixes.
 *   - Never invents or extrapolates coordinates beyond the latest accepted fix.
 *   - Immediately stops wheel spin and lean when stationary, offline, or stale.
 *   - Rejects duplicate/out-of-order timestamps and jitter noise (< 1.5 m).
 *   - Keeps hot animation state in refs for minimal React re-renders.
 */

import { useEffect, useRef } from 'react';
import { calculateHaversineDistance } from '../../services/trackingMath';
import { isValidCoordinate, type LatLngCoordinate } from '../../services/coordinates';
import {
  WORKER_MARKER_JITTER_METERS,
  recommendedAnimationDurationMs,
} from '../../services/workerMarkerMotion';
import {
  computeWheelSpinDeltaRad,
  interpolateCoordinate,
  shouldAnimateScooter,
} from '../../services/scooterMotion';

export interface SmoothWorkerFixInput {
  latitude: number;
  longitude: number;
  heading?: number | null;
  timestampMs?: number | null;
  speedMps?: number | null;
  isLive: boolean;
  isGpsStale: boolean;
  animationDurationHintMs?: number | null;
}

export interface SmoothWorkerSample {
  coordinate: LatLngCoordinate;
  wheelDeltaRad: number;
  speedMps: number;
  isMoving: boolean;
}

export function useSmoothWorkerTracking(input: SmoothWorkerFixInput) {
  const {
    latitude,
    longitude,
    timestampMs,
    speedMps,
    isLive,
    isGpsStale,
    animationDurationHintMs,
  } = input;

  const valid = isValidCoordinate(latitude, longitude);
  const fromCoordRef = useRef<LatLngCoordinate>({
    latitude: valid ? latitude : 0,
    longitude: valid ? longitude : 0,
  });
  const toCoordRef = useRef<LatLngCoordinate>({
    latitude: valid ? latitude : 0,
    longitude: valid ? longitude : 0,
  });
  const currentCoordRef = useRef<LatLngCoordinate>({
    latitude: valid ? latitude : 0,
    longitude: valid ? longitude : 0,
  });
  const animStartMsRef = useRef<number>(0);
  const animDurationMsRef = useRef<number>(0);
  const lastAcceptedTsRef = useRef<number | null>(timestampMs ?? null);
  const lastDistanceMetersRef = useRef<number>(0);
  const displayedSpeedMpsRef = useRef<number>(0);
  const isLiveRef = useRef<boolean>(isLive);
  const isStaleRef = useRef<boolean>(isGpsStale);
  const initializedRef = useRef<boolean>(valid);

  isLiveRef.current = isLive;
  isStaleRef.current = isGpsStale;

  useEffect(() => {
    if (!valid) return;
    if (!initializedRef.current) {
      initializedRef.current = true;
      fromCoordRef.current = { latitude, longitude };
      toCoordRef.current = { latitude, longitude };
      currentCoordRef.current = { latitude, longitude };
      lastAcceptedTsRef.current = timestampMs ?? null;
      animDurationMsRef.current = 0;
      displayedSpeedMpsRef.current = 0;
      return;
    }

    if (isGpsStale || !isLive) {
      // Do not animate stale/disconnected fixes; hold at last known real position.
      animDurationMsRef.current = 0;
      displayedSpeedMpsRef.current = 0;
      return;
    }

    if (
      timestampMs != null &&
      lastAcceptedTsRef.current != null &&
      timestampMs <= lastAcceptedTsRef.current
    ) {
      // Duplicate or out-of-order fix rejected safely.
      return;
    }

    const distance = calculateHaversineDistance(
      toCoordRef.current.latitude,
      toCoordRef.current.longitude,
      latitude,
      longitude,
    );
    const gapMs =
      timestampMs != null && lastAcceptedTsRef.current != null
        ? timestampMs - lastAcceptedTsRef.current
        : undefined;

    lastAcceptedTsRef.current = timestampMs ?? lastAcceptedTsRef.current;

    if (distance < WORKER_MARKER_JITTER_METERS) {
      lastDistanceMetersRef.current = 0;
      displayedSpeedMpsRef.current = 0;
      animDurationMsRef.current = 0;
      return;
    }

    const durationMs = recommendedAnimationDurationMs(
      animationDurationHintMs,
      gapMs,
      process.env.EXPO_PUBLIC_TRACKING_RELIABILITY_ENABLED === 'true',
    );
    const computedSpeed =
      typeof speedMps === 'number' && Number.isFinite(speedMps) && speedMps >= 0
        ? speedMps
        : gapMs && gapMs > 0
          ? distance / (gapMs / 1000)
          : distance / Math.max(1, durationMs / 1000);

    fromCoordRef.current = { ...currentCoordRef.current };
    toCoordRef.current = { latitude, longitude };
    lastDistanceMetersRef.current = distance;
    displayedSpeedMpsRef.current = computedSpeed;
    animStartMsRef.current = Date.now();
    animDurationMsRef.current = durationMs;
  }, [latitude, longitude, timestampMs, speedMps, isLive, isGpsStale, valid, animationDurationHintMs]);

  const sampleRef = useRef<(nowMs: number, dtSeconds: number) => SmoothWorkerSample>(
    (nowMs: number, dtSeconds: number) => {
      const duration = animDurationMsRef.current;
      const elapsed = nowMs - animStartMsRef.current;
      const isInterpolating = duration > 0 && elapsed < duration && !isStaleRef.current && isLiveRef.current;

      if (duration > 0) {
        const t = Math.min(1, Math.max(0, elapsed / duration));
        currentCoordRef.current = isStaleRef.current || !isLiveRef.current
          ? currentCoordRef.current
          : interpolateCoordinate(fromCoordRef.current, toCoordRef.current, t);
      }

      const speed = isInterpolating ? displayedSpeedMpsRef.current : 0;
      const isMoving = shouldAnimateScooter({
        isLive: isLiveRef.current,
        isGpsStale: isStaleRef.current,
        isInterpolating,
        speedMps: speed,
        distanceMeters: lastDistanceMetersRef.current,
      });

      return {
        coordinate: currentCoordRef.current,
        wheelDeltaRad: computeWheelSpinDeltaRad(speed, dtSeconds, isMoving),
        speedMps: speed,
        isMoving,
      };
    },
  );

  return {
    currentCoordRef,
    displayedSpeedMpsRef,
    sampleTracking: sampleRef.current,
  };
}
