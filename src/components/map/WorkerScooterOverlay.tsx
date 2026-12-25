/**
 * WorkerScooterOverlay.tsx
 *
 * Transparent, touch-pass-through 3D scooter overlay synchronized with Google Maps
 * native coordinate projection (`MapView.pointForCoordinate`).
 *
 * - Keeps all map gestures, route polylines, and customer destination pins unobstructed.
 * - Positions the single GPU-rendered WorkerScooterScene via Animated.Value transforms
 *   so frame-by-frame motion triggers zero React re-renders.
 * - Hides gracefully when worker coordinate is invalid or panned off-screen.
 * - Triggers `onFallback` if GL initialization fails or context loss persists, so
 *   GoogleMapView keeps displaying the stable legacy marker.
 */

import React, { memo, useCallback, useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type MapView from 'react-native-maps';
import {
  SCOOTER_OVERLAY_SIZE_DP,
  computeZoomScale,
} from '../../services/scooterMotion';
import { useSmoothWorkerTracking } from './useSmoothWorkerTracking';
import { useScooterHeading } from './useScooterHeading';
import { useMapProjection } from './useMapProjection';
import {
  WorkerScooterScene,
  type RenderQualityTier,
  type ScooterPerfSample,
} from './WorkerScooterScene';

export interface WorkerScooterOverlayProps {
  mapRef: React.RefObject<MapView | null>;
  isMapReady: boolean;
  viewportWidth: number;
  viewportHeight: number;
  longitudeDelta?: number | null;
  cameraBearingDeg?: number;
  regionVersion: number;
  latitude: number;
  longitude: number;
  heading?: number | null;
  speedMps?: number | null;
  timestampMs?: number | null;
  isLive: boolean;
  isGpsStale: boolean;
  animationDurationHintMs?: number | null;
  quality?: RenderQualityTier;
  onFallback?: () => void;
  onPerfSample?: (sample: ScooterPerfSample) => void;
}

export const WorkerScooterOverlay = memo(function WorkerScooterOverlay({
  mapRef,
  isMapReady,
  viewportWidth,
  viewportHeight,
  longitudeDelta,
  cameraBearingDeg = 0,
  regionVersion,
  latitude,
  longitude,
  heading,
  speedMps,
  timestampMs,
  isLive,
  isGpsStale,
  animationDurationHintMs,
  quality = 'medium',
  onFallback,
  onPerfSample,
}: WorkerScooterOverlayProps) {
  const translateX = useRef(new Animated.Value(-9999)).current;
  const translateY = useRef(new Animated.Value(-9999)).current;
  const scaleAnim = useRef(new Animated.Value(computeZoomScale(longitudeDelta))).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const lastVisibleRef = useRef(false);

  const { sampleTracking, currentCoordRef } = useSmoothWorkerTracking({
    latitude,
    longitude,
    heading,
    timestampMs,
    speedMps,
    isLive,
    isGpsStale,
    animationDurationHintMs,
  });

  const { stepHeading } = useScooterHeading({
    heading,
    cameraBearing: cameraBearingDeg,
    speedMps: speedMps ?? 0,
  });

  const { projectedRef, projectCoordinate } = useMapProjection({
    mapRef,
    isMapReady,
    viewportWidth,
    viewportHeight,
    cameraBearingDeg,
    regionVersion,
  });

  // Smooth zoom-proportional scale
  useEffect(() => {
    const nextScale = computeZoomScale(longitudeDelta);
    scaleAnim.setValue(nextScale);
  }, [longitudeDelta, scaleAnim]);

  // Re-project immediately whenever incoming worker coordinate or map readiness changes
  useEffect(() => {
    if (isMapReady) {
      void projectCoordinate({ latitude, longitude }, true);
    }
  }, [latitude, longitude, isMapReady, projectCoordinate]);

  const handleFrameTick = useCallback(
    (nowMs: number, dtSeconds: number) => {
      const sample = sampleTracking(nowMs, dtSeconds);
      const headingPose = stepHeading(dtSeconds, sample.isMoving, sample.speedMps);

      // Keep screen projection tightly synchronized with interpolated GPS coordinate
      void projectCoordinate(currentCoordRef.current, false);

      const proj = projectedRef.current;
      if (proj.visible && proj.point) {
        // Anchor scooter's wheel-ground contact slightly below canvas center
        const half = SCOOTER_OVERLAY_SIZE_DP / 2;
        const anchorOffsetY = SCOOTER_OVERLAY_SIZE_DP * 0.64;
        translateX.setValue(proj.point.x - half);
        translateY.setValue(proj.point.y - anchorOffsetY);
        if (!lastVisibleRef.current) {
          lastVisibleRef.current = true;
          opacityAnim.setValue(1);
        }
      } else if (lastVisibleRef.current) {
        lastVisibleRef.current = false;
        opacityAnim.setValue(0);
      }

      return {
        yawRad: headingPose.yawRad,
        leanRad: headingPose.leanRad,
        wheelDeltaRad: sample.wheelDeltaRad,
        isMoving: sample.isMoving,
      };
    },
    [
      sampleTracking,
      stepHeading,
      projectCoordinate,
      currentCoordRef,
      projectedRef,
      translateX,
      translateY,
      opacityAnim,
    ],
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View
        testID="worker-scooter-overlay"
        pointerEvents="none"
        style={[
          styles.overlayAnchor,
          {
            width: SCOOTER_OVERLAY_SIZE_DP,
            height: SCOOTER_OVERLAY_SIZE_DP,
            opacity: opacityAnim,
            transform: [
              { translateX },
              { translateY },
              { scale: scaleAnim },
            ],
          },
        ]}
      >
        <WorkerScooterScene
          size={SCOOTER_OVERLAY_SIZE_DP}
          visible={isMapReady}
          quality={quality}
          onFrameTick={handleFrameTick}
          onContextLost={onFallback}
          onPerfSample={onPerfSample}
        />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  overlayAnchor: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 40,
  },
});

export default WorkerScooterOverlay;
