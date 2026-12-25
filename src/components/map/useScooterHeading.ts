/**
 * useScooterHeading.ts
 *
 * Stabilizes incoming compass headings using shortest-angle delta & deadband
 * jitter filtering, and exposes refs for smooth 60 FPS heading interpolation,
 * camera-bearing compensation, and subtle turn-rate lean angles without causing
 * React re-renders per frame.
 */

import { useEffect, useRef } from 'react';
import { normalizeHeading, shortestAngleDistance } from '../../services/trackingMath';
import {
  compassHeadingToThreeYawRad,
  computeScooterLeanRad,
  stabilizeHeadingDeg,
} from '../../services/scooterMotion';

export interface UseScooterHeadingInput {
  heading?: number | null;
  cameraBearing?: number;
  speedMps?: number;
}

export interface ScooterHeadingState {
  currentHeadingDeg: number;
  targetHeadingDeg: number;
  currentTurnRateDegPerSec: number;
  step: (dtSeconds: number, animateLean: boolean, speedMps: number) => {
    yawRad: number;
    leanRad: number;
    headingDeg: number;
  };
}

export function useScooterHeading({
  heading,
  cameraBearing = 0,
  speedMps = 0,
}: UseScooterHeadingInput) {
  const initialHeading =
    typeof heading === 'number' && Number.isFinite(heading) ? normalizeHeading(heading) : 0;
  const currentHeadingRef = useRef<number>(initialHeading);
  const targetHeadingRef = useRef<number>(initialHeading);
  const cameraBearingRef = useRef<number>(cameraBearing);
  const smoothedLeanRef = useRef<number>(0);

  cameraBearingRef.current = Number.isFinite(cameraBearing) ? cameraBearing : 0;

  useEffect(() => {
    if (typeof heading !== 'number' || !Number.isFinite(heading)) return;
    targetHeadingRef.current = stabilizeHeadingDeg(targetHeadingRef.current, heading, speedMps, 3);
  }, [heading, speedMps]);

  const stepRef = useRef<ScooterHeadingState['step']>(
    (dtSeconds: number, animateLean: boolean, liveSpeedMps: number) => {
      const safeDt = Math.max(0.001, Math.min(0.1, dtSeconds));
      const deltaDeg = shortestAngleDistance(currentHeadingRef.current, targetHeadingRef.current);
      // Critically smoothed turn rate (~6.5 rad/s exponential smoothing)
      const alpha = 1 - Math.exp(-6.5 * safeDt);
      const stepDeg = deltaDeg * alpha;
      currentHeadingRef.current = normalizeHeading(currentHeadingRef.current + stepDeg);

      const turnRateDegPerSec = stepDeg / safeDt;
      const targetLeanRad = computeScooterLeanRad(turnRateDegPerSec, liveSpeedMps, animateLean);
      const leanAlpha = 1 - Math.exp(-7 * safeDt);
      smoothedLeanRef.current += (targetLeanRad - smoothedLeanRef.current) * leanAlpha;

      return {
        yawRad: compassHeadingToThreeYawRad(currentHeadingRef.current, cameraBearingRef.current),
        leanRad: smoothedLeanRef.current,
        headingDeg: currentHeadingRef.current,
      };
    },
  );

  return {
    currentHeadingRef,
    targetHeadingRef,
    stepHeading: stepRef.current,
  };
}
