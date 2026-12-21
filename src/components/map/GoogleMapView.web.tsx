/**
 * GoogleMapView (Web implementation)
 *
 * Metro resolves this `.web.tsx` module on web while Android and iOS use
 * `GoogleMapView.tsx` (`react-native-maps`).
 * - In `picker` mode (or when `showCenterPin` is true), renders a smooth,
 *   interactive Web Mercator street-tile map with pointer drag-to-pan,
 *   wheel/button zoom, camera animations, and `DeliveryCenterPin`.
 * - In `tracking` / `view` modes, preserves the lightweight preview card.
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Typography } from '../../constants/theme';
import { isValidCoordinate } from '../../services/coordinates';
import { DeliveryCenterPin } from './DeliveryCenterPin';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type MapPoint = Coordinates;

export interface WebRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface GoogleMapHandle {
  recenterToCustomerGps: () => void;
  fitRouteBounds: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  animateToRegion: (region: WebRegion, duration?: number) => void;
  animateToCoordinate: (coord: Coordinates, duration?: number) => void;
}

export interface GoogleMapViewProps {
  mode?: 'view' | 'picker' | 'tracking';
  initialRegion?: WebRegion;
  initialLat?: number;
  initialLng?: number;
  initialZoom?: number;
  customerLat?: number;
  customerLng?: number;
  customerLocation?: MapPoint;
  customerTitle?: string;
  customerAddress?: string;
  customerGpsLat?: number;
  customerGpsLng?: number;
  customerGpsAccuracyMeters?: number | null;
  followWorker?: boolean;
  onUserMapGesture?: () => void;
  partnerLat?: number;
  partnerLng?: number;
  partnerBearing?: number;
  partnerName?: string;
  serviceCategory?: string;
  hasPartnerLocation?: boolean;
  providerLocation?: MapPoint;
  routeCoordinates?: [number, number][] | MapPoint[];
  coordinateFormat?: 'geojson' | 'latlng';
  showCenterPin?: boolean;
  centerPinLabel?: string;
  onCoordinatesChange?: (coords: Coordinates) => void;
  onMapMoved?: (point: MapPoint) => void;
  status?: string;
  etaText?: string;
  distanceText?: string;
  isLiveConnected?: boolean;
  isGpsStale?: boolean;
  lastUpdateTimestamp?: number | null;
  fitPadding?: { top: number; right: number; bottom: number; left: number };
  showControls?: boolean;
  showEtaBadge?: boolean;
  isDetectingGps?: boolean;
  onRecenterPress?: () => void;
  onMapLoaded?: () => void;
  onError?: (error: string) => void;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_LAT = 17.4156;
const DEFAULT_LNG = 78.4347;
const TILE_SIZE = 256;
const MIN_ZOOM = 10;
const MAX_ZOOM = 19;

function clampLat(lat: number): number {
  return Math.max(-85.0511, Math.min(85.0511, lat));
}

function wrapLng(lng: number): number {
  let l = lng;
  while (l > 180) l -= 360;
  while (l < -180) l += 360;
  return l;
}

function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((wrapLng(lng) + 180) / 360) * scale;
  const sinLat = Math.sin((clampLat(lat) * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldPxToLatLng(x: number, y: number, zoom: number): Coordinates {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = wrapLng((x / scale) * 360 - 180);
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = clampLat((180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))));
  return { latitude: lat, longitude: lng };
}

function deltaToZoom(latDelta?: number): number {
  if (!latDelta || !Number.isFinite(latDelta) || latDelta <= 0) return 16;
  const z = Math.round(Math.log2(360 / latDelta));
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

export const GoogleMapView = forwardRef<GoogleMapHandle, GoogleMapViewProps>(
  function GoogleMapViewWeb(
    {
      mode = 'view',
      initialRegion,
      initialLat,
      initialLng,
      initialZoom = 16,
      customerLat,
      customerLng,
      customerLocation,
      customerAddress,
      customerGpsLat,
      customerGpsLng,
      partnerLat,
      partnerLng,
      providerLocation,
      hasPartnerLocation,
      showCenterPin = false,
      centerPinLabel = 'Deliver here',
      onCoordinatesChange,
      onMapMoved,
      etaText,
      distanceText,
      onRecenterPress,
      onMapLoaded,
      style,
    },
    ref
  ) {
    const effCustomerLat = customerLocation?.latitude ?? customerLat;
    const effCustomerLng = customerLocation?.longitude ?? customerLng;

    const startLat = isValidCoordinate(initialRegion?.latitude ?? NaN, initialRegion?.longitude ?? NaN)
      ? initialRegion!.latitude
      : isValidCoordinate(effCustomerLat ?? NaN, effCustomerLng ?? NaN)
        ? effCustomerLat!
        : isValidCoordinate(initialLat ?? NaN, initialLng ?? NaN)
          ? initialLat!
          : DEFAULT_LAT;

    const startLng = isValidCoordinate(initialRegion?.latitude ?? NaN, initialRegion?.longitude ?? NaN)
      ? initialRegion!.longitude
      : isValidCoordinate(effCustomerLat ?? NaN, effCustomerLng ?? NaN)
        ? effCustomerLng!
        : isValidCoordinate(initialLat ?? NaN, initialLng ?? NaN)
          ? initialLng!
          : DEFAULT_LNG;

    const [center, setCenter] = useState<Coordinates>({ latitude: startLat, longitude: startLng });
    const [zoom, setZoom] = useState<number>(
      initialRegion?.latitudeDelta
        ? deltaToZoom(initialRegion.latitudeDelta)
        : Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(initialZoom)))
    );
    const [viewport, setViewport] = useState<{ width: number; height: number }>({
      width: 390,
      height: 520,
    });

    const centerRef = useRef(center);
    centerRef.current = center;
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;

    const dragRef = useRef<{
      active: boolean;
      startClientX: number;
      startClientY: number;
      startWorldX: number;
      startWorldY: number;
      moved: boolean;
    }>({
      active: false,
      startClientX: 0,
      startClientY: 0,
      startWorldX: 0,
      startWorldY: 0,
      moved: false,
    });

    const pinLiftAnim = useRef(new Animated.Value(0)).current;
    const shadowScaleAnim = useRef(new Animated.Value(1)).current;

    const emitCoords = useCallback(
      (next: Coordinates) => {
        if (!isValidCoordinate(next.latitude, next.longitude)) return;
        onCoordinatesChange?.(next);
        onMapMoved?.(next);
      },
      [onCoordinatesChange, onMapMoved]
    );

    const liftPin = useCallback(() => {
      Animated.parallel([
        Animated.timing(pinLiftAnim, { toValue: -13, duration: 140, useNativeDriver: true }),
        Animated.timing(shadowScaleAnim, { toValue: 0.65, duration: 140, useNativeDriver: true }),
      ]).start();
    }, [pinLiftAnim, shadowScaleAnim]);

    const dropPin = useCallback(() => {
      Animated.parallel([
        Animated.spring(pinLiftAnim, { toValue: 0, friction: 6, tension: 110, useNativeDriver: true }),
        Animated.spring(shadowScaleAnim, { toValue: 1, friction: 6, tension: 110, useNativeDriver: true }),
      ]).start();
    }, [pinLiftAnim, shadowScaleAnim]);

    const jumpTo = useCallback(
      (coord: Coordinates, nextZoom?: number, shouldEmit = true) => {
        if (!isValidCoordinate(coord.latitude, coord.longitude)) return;
        liftPin();
        setCenter(coord);
        if (typeof nextZoom === 'number') {
          setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoom))));
        }
        setTimeout(() => {
          dropPin();
          if (shouldEmit) emitCoords(coord);
        }, 160);
      },
      [liftPin, dropPin, emitCoords]
    );

    useImperativeHandle(
      ref,
      () => ({
        recenterToCustomerGps: () => {
          onRecenterPress?.();
          if (isValidCoordinate(customerGpsLat ?? NaN, customerGpsLng ?? NaN)) {
            jumpTo({ latitude: customerGpsLat!, longitude: customerGpsLng! }, 16);
          } else if (isValidCoordinate(effCustomerLat ?? NaN, effCustomerLng ?? NaN)) {
            jumpTo({ latitude: effCustomerLat!, longitude: effCustomerLng! }, 16);
          }
        },
        fitRouteBounds: () => {},
        zoomIn: () => {
          setZoom((z) => Math.min(MAX_ZOOM, z + 1));
        },
        zoomOut: () => {
          setZoom((z) => Math.max(MIN_ZOOM, z - 1));
        },
        animateToRegion: (region: WebRegion) => {
          jumpTo(
            { latitude: region.latitude, longitude: region.longitude },
            deltaToZoom(region.latitudeDelta)
          );
        },
        animateToCoordinate: (coord: Coordinates) => {
          jumpTo(coord);
        },
      }),
      [onRecenterPress, customerGpsLat, customerGpsLng, effCustomerLat, effCustomerLng, jumpTo]
    );

    useEffect(() => {
      onMapLoaded?.();
    }, [onMapLoaded]);

    const handleLayout = useCallback((e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      if (width > 0 && height > 0) {
        setViewport((prev) =>
          Math.abs(prev.width - width) > 1 || Math.abs(prev.height - height) > 1
            ? { width, height }
            : prev
        );
      }
    }, []);

    const isPicker = mode === 'picker' || showCenterPin;

    const tiles = useMemo(() => {
      if (!isPicker) return [];
      const z = zoom;
      const numTiles = Math.pow(2, z);
      const centerWorld = latLngToWorldPx(center.latitude, center.longitude, z);
      const halfW = viewport.width / 2;
      const halfH = viewport.height / 2;

      const minTileX = Math.floor((centerWorld.x - halfW) / TILE_SIZE) - 1;
      const maxTileX = Math.floor((centerWorld.x + halfW) / TILE_SIZE) + 1;
      const minTileY = Math.max(0, Math.floor((centerWorld.y - halfH) / TILE_SIZE) - 1);
      const maxTileY = Math.min(numTiles - 1, Math.floor((centerWorld.y + halfH) / TILE_SIZE) + 1);

      const list: { key: string; url: string; left: number; top: number }[] = [];
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
          const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
          const left = Math.round(tx * TILE_SIZE - centerWorld.x + halfW);
          const top = Math.round(ty * TILE_SIZE - centerWorld.y + halfH);
          list.push({
            key: `${z}-${wrappedX}-${ty}-${tx}`,
            url: `https://tile.openstreetmap.org/${z}/${wrappedX}/${ty}.png`,
            left,
            top,
          });
        }
      }
      return list;
    }, [isPicker, zoom, center.latitude, center.longitude, viewport.width, viewport.height]);

    if (isPicker) {
      const handlePointerDown = (e: any) => {
        const clientX = e.nativeEvent?.clientX ?? e.clientX ?? 0;
        const clientY = e.nativeEvent?.clientY ?? e.clientY ?? 0;
        const world = latLngToWorldPx(centerRef.current.latitude, centerRef.current.longitude, zoomRef.current);
        dragRef.current = {
          active: true,
          startClientX: clientX,
          startClientY: clientY,
          startWorldX: world.x,
          startWorldY: world.y,
          moved: false,
        };
        try {
          e.currentTarget?.setPointerCapture?.(e.pointerId);
        } catch {}
        liftPin();
      };

      const handlePointerMove = (e: any) => {
        if (!dragRef.current.active) return;
        const clientX = e.nativeEvent?.clientX ?? e.clientX ?? 0;
        const clientY = e.nativeEvent?.clientY ?? e.clientY ?? 0;
        const dx = clientX - dragRef.current.startClientX;
        const dy = clientY - dragRef.current.startClientY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
          dragRef.current.moved = true;
        }
        const next = worldPxToLatLng(
          dragRef.current.startWorldX - dx,
          dragRef.current.startWorldY - dy,
          zoomRef.current
        );
        setCenter(next);
      };

      const handlePointerUp = () => {
        if (!dragRef.current.active) return;
        const didMove = dragRef.current.moved;
        dragRef.current.active = false;
        dropPin();
        if (didMove) {
          emitCoords(centerRef.current);
        }
      };

      const handleWheel = (e: any) => {
        const deltaY = e.nativeEvent?.deltaY ?? e.deltaY ?? 0;
        if (deltaY === 0) return;
        setZoom((z) =>
          deltaY < 0 ? Math.min(MAX_ZOOM, z + 1) : Math.max(MIN_ZOOM, z - 1)
        );
      };

      const webInteractiveProps: any = {
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerUp: handlePointerUp,
        onPointerCancel: handlePointerUp,
        onWheel: handleWheel,
      };

      return (
        <View
          testID="interactive-picker-map"
          onLayout={handleLayout}
          style={[styles.pickerContainer, style]}
          {...webInteractiveProps}
        >
          <View
            style={[
              StyleSheet.absoluteFill,
              // Subtle desaturation to match MINIMAL_LIGHT_MAP_STYLE on native
              { filter: 'saturate(0.45) brightness(1.03) contrast(0.96)' } as any,
            ]}
            pointerEvents="none"
          >
            {tiles.map((tile) => (
              <Image
                key={tile.key}
                source={{ uri: tile.url }}
                style={[
                  styles.tileImage,
                  {
                    left: tile.left,
                    top: tile.top,
                  },
                ]}
                contentFit="cover"
                transition={120}
              />
            ))}
          </View>

          <DeliveryCenterPin
            label={centerPinLabel}
            pinLiftAnim={pinLiftAnim}
            shadowScaleAnim={shadowScaleAnim}
          />
        </View>
      );
    }

    const effPartnerLat = providerLocation?.latitude ?? partnerLat;
    const effPartnerLng = providerLocation?.longitude ?? partnerLng;
    const hasCustomer = isValidCoordinate(effCustomerLat ?? NaN, effCustomerLng ?? NaN);
    const hasPartner =
      (hasPartnerLocation || Boolean(providerLocation)) &&
      isValidCoordinate(effPartnerLat ?? NaN, effPartnerLng ?? NaN);

    return (
      <View style={[styles.container, style]}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="map-outline" size={28} color={Colors.primary} />
          </View>
          <Text style={styles.title}>
            {mode === 'tracking'
              ? 'Live Map Available on Mobile App'
              : 'Map Preview Available on Mobile App'}
          </Text>
          <Text style={styles.subtitle}>
            {customerAddress
              ? customerAddress
              : 'Interactive Google Maps tracking runs on Android and iOS.'}
          </Text>
          {etaText || distanceText ? (
            <Text style={styles.meta}>
              {[etaText, distanceText].filter(Boolean).join(' • ')}
            </Text>
          ) : null}
          {hasCustomer || hasPartner ? (
            <Text style={styles.coords}>
              {hasPartner
                ? `Partner: ${effPartnerLat!.toFixed(5)}, ${effPartnerLng!.toFixed(5)}`
                : ''}
              {hasPartner && hasCustomer ? '  |  ' : ''}
              {hasCustomer
                ? `Destination: ${effCustomerLat!.toFixed(5)}, ${effCustomerLng!.toFixed(5)}`
                : ''}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  pickerContainer: {
    flex: 1,
    minHeight: 260,
    backgroundColor: '#EDF2F7',
    overflow: 'hidden',
    position: 'relative',
    // @ts-ignore web cursor & touch gesture hints
    cursor: 'grab',
    // @ts-ignore
    touchAction: 'none',
    // @ts-ignore
    userSelect: 'none',
  },
  tileImage: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  container: {
    flex: 1,
    minHeight: 200,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    maxWidth: 360,
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 15,
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  meta: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 13,
    color: Colors.primary,
    marginTop: 2,
  },
  coords: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
  },
});

export default GoogleMapView;
