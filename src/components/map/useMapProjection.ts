/**
 * useMapProjection.ts
 *
 * Converts genuine geographic coordinates into native screen pixel coordinates
 * using MapView.pointForCoordinate, staying synchronized with camera panning,
 * zooming, bearing rotation, and map gestures.
 *
 * Throttled projection prevents bridge saturation while keeping the overlay
 * tightly anchored over the worker's real location without visual drift.
 */

import { useCallback, useEffect, useRef } from 'react';
import type MapView from 'react-native-maps';
import type { LatLngCoordinate } from '../../services/coordinates';
import { isValidCoordinate } from '../../services/coordinates';
import { isScreenPointVisible, type ScreenPoint } from '../../services/scooterMotion';

export interface MapProjectionState {
  point: ScreenPoint | null;
  visible: boolean;
  cameraBearingDeg: number;
}

export interface UseMapProjectionInput {
  mapRef: React.RefObject<MapView | null>;
  isMapReady: boolean;
  viewportWidth: number;
  viewportHeight: number;
  cameraBearingDeg?: number;
  regionVersion: number;
}

export function useMapProjection({
  mapRef,
  isMapReady,
  viewportWidth,
  viewportHeight,
  cameraBearingDeg = 0,
  regionVersion,
}: UseMapProjectionInput) {
  const projectedRef = useRef<MapProjectionState>({
    point: null,
    visible: false,
    cameraBearingDeg,
  });
  const inFlightRef = useRef(false);
  const lastProjectedAtRef = useRef(0);
  const lastCoordRef = useRef<LatLngCoordinate | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    projectedRef.current.cameraBearingDeg = Number.isFinite(cameraBearingDeg)
      ? cameraBearingDeg
      : 0;
  }, [cameraBearingDeg]);

  const projectCoordinate = useCallback(
    async (coord: LatLngCoordinate, force = false): Promise<MapProjectionState> => {
      lastCoordRef.current = coord;
      if (
        !isMapReady ||
        !mapRef.current ||
        !isValidCoordinate(coord.latitude, coord.longitude) ||
        viewportWidth <= 0 ||
        viewportHeight <= 0
      ) {
        projectedRef.current = {
          point: null,
          visible: false,
          cameraBearingDeg: projectedRef.current.cameraBearingDeg,
        };
        return projectedRef.current;
      }

      const now = Date.now();
      if (!force && (inFlightRef.current || now - lastProjectedAtRef.current < 32)) {
        return projectedRef.current;
      }

      inFlightRef.current = true;
      lastProjectedAtRef.current = now;
      try {
        const pt = await mapRef.current.pointForCoordinate(coord);
        if (!mountedRef.current) return projectedRef.current;
        if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
          projectedRef.current = {
            point: { x: pt.x, y: pt.y },
            visible: isScreenPointVisible(pt, viewportWidth, viewportHeight),
            cameraBearingDeg: projectedRef.current.cameraBearingDeg,
          };
        }
      } catch {
        // Native map may momentarily reject projection during remount/gesture teardown
      } finally {
        inFlightRef.current = false;
      }
      return projectedRef.current;
    },
    [isMapReady, mapRef, viewportWidth, viewportHeight],
  );

  // Immediately re-project whenever the map camera moves/zooms/rotates
  useEffect(() => {
    if (lastCoordRef.current) {
      void projectCoordinate(lastCoordRef.current, true);
    }
  }, [regionVersion, projectCoordinate]);

  return {
    projectedRef,
    projectCoordinate,
  };
}
