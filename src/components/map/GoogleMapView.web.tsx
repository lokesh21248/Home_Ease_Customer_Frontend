/**
 * GoogleMapView (Web implementation)
 *
 * Connects the configured `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` via the official
 * Google Maps JavaScript SDK (`google.maps.Map`) with `MINIMAL_LIGHT_MAP_STYLE`
 * on Web, matching Android/iOS `react-native-maps` (`PROVIDER_GOOGLE`).
 * Automatically degrades to interactive street tiles only if no API key is set
 * or if `window.gm_authFailure` fires (e.g. restricted HTTP referer).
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
  View,
  ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { MINIMAL_LIGHT_MAP_STYLE } from '../../constants/mapStyle';
import {
  getGoogleMapsApiKey,
  hasGoogleMapsAuthFailed,
  loadGoogleMapsWebSdk,
  onGoogleMapsAuthFailure,
} from '../../config/googleMaps';
import {
  isValidCoordinate,
  toGoogleMapCoordinates,
} from '../../services/coordinates';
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

const DEFAULT_LAT = 17.4947;
const DEFAULT_LNG = 78.3996;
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
      customerGpsLat,
      customerGpsLng,
      partnerLat,
      partnerLng,
      providerLocation,
      hasPartnerLocation,
      routeCoordinates,
      coordinateFormat = 'geojson',
      showCenterPin = false,
      centerPinLabel = 'Deliver here',
      onCoordinatesChange,
      onMapMoved,
      onRecenterPress,
      onMapLoaded,
      onError,
      style,
    },
    ref
  ) {
    const effCustomerLat = customerLocation?.latitude ?? customerLat;
    const effCustomerLng = customerLocation?.longitude ?? customerLng;
    const effPartnerLat = providerLocation?.latitude ?? partnerLat;
    const effPartnerLng = providerLocation?.longitude ?? partnerLng;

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

    const apiKey = getGoogleMapsApiKey();
    const [useFallbackTiles, setUseFallbackTiles] = useState<boolean>(
      !apiKey || hasGoogleMapsAuthFailed()
    );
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

    const mapDomRef = useRef<HTMLDivElement | null>(null);
    const googleMapInstanceRef = useRef<any>(null);
    const customerMarkerRef = useRef<any>(null);
    const partnerMarkerRef = useRef<any>(null);
    const polylineRef = useRef<any>(null);
    const suppressNextIdleEmitRef = useRef<boolean>(true);

    const centerRef = useRef(center);
    centerRef.current = center;
    const zoomRef = useRef(zoom);
    zoomRef.current = zoom;

    const onCoordsRef = useRef(onCoordinatesChange);
    onCoordsRef.current = onCoordinatesChange;
    const onMovedRef = useRef(onMapMoved);
    onMovedRef.current = onMapMoved;

    const pinLiftAnim = useRef(new Animated.Value(0)).current;
    const shadowScaleAnim = useRef(new Animated.Value(1)).current;

    const isPicker = mode === 'picker' || showCenterPin;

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

    const emitCoords = useCallback((next: Coordinates) => {
      if (!isValidCoordinate(next.latitude, next.longitude)) return;
      onCoordsRef.current?.(next);
      onMovedRef.current?.(next);
    }, []);

    // Subscribe to Google Maps auth failure to degrade cleanly if referer/key is rejected
    useEffect(() => {
      return onGoogleMapsAuthFailure(() => {
        setUseFallbackTiles(true);
        onError?.('Google Maps API key rejected for current web origin; using street tile fallback');
      });
    }, [onError]);

    // Mount official Google Maps JavaScript SDK instance when API key is connected
    useEffect(() => {
      if (useFallbackTiles || !apiKey) return;
      let cancelled = false;
      const listeners: any[] = [];

      loadGoogleMapsWebSdk(apiKey)
        .then((gmaps) => {
          if (cancelled || !mapDomRef.current || hasGoogleMapsAuthFailed()) {
            if (hasGoogleMapsAuthFailed()) setUseFallbackTiles(true);
            return;
          }

          const map = new gmaps.Map(mapDomRef.current, {
            center: { lat: centerRef.current.latitude, lng: centerRef.current.longitude },
            zoom: zoomRef.current,
            styles: MINIMAL_LIGHT_MAP_STYLE,
            disableDefaultUI: true,
            clickableIcons: false,
            gestureHandling: 'greedy',
            backgroundColor: '#FAFAFA',
          });

          googleMapInstanceRef.current = map;
          suppressNextIdleEmitRef.current = true;

          listeners.push(
            map.addListener('dragstart', () => {
              if (isPicker) liftPin();
            })
          );

          listeners.push(
            map.addListener('idle', () => {
              const c = map.getCenter();
              const z = map.getZoom();
              if (typeof z === 'number') setZoom(z);
              if (c) {
                const next = { latitude: c.lat(), longitude: c.lng() };
                setCenter(next);
                if (isPicker) {
                  dropPin();
                  if (suppressNextIdleEmitRef.current) {
                    suppressNextIdleEmitRef.current = false;
                  } else {
                    emitCoords(next);
                  }
                }
              }
            })
          );

          onMapLoaded?.();
        })
        .catch((err) => {
          if (!cancelled) {
            setUseFallbackTiles(true);
            onError?.(err?.message || 'Unable to load Google Maps Web SDK');
          }
        });

      return () => {
        cancelled = true;
        listeners.forEach((l) => {
          try {
            l?.remove?.();
          } catch {}
        });
        googleMapInstanceRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [apiKey, useFallbackTiles, isPicker]);

    // Sync markers and route polyline in tracking / view mode when Google Maps JS instance is active
    useEffect(() => {
      const map = googleMapInstanceRef.current;
      const gmaps = typeof window !== 'undefined' ? (window as any).google?.maps : null;
      if (!map || !gmaps || isPicker) return;

      if (isValidCoordinate(effCustomerLat ?? NaN, effCustomerLng ?? NaN)) {
        const pos = { lat: effCustomerLat!, lng: effCustomerLng! };
        if (!customerMarkerRef.current) {
          customerMarkerRef.current = new gmaps.Marker({
            position: pos,
            map,
            title: 'Destination',
          });
        } else {
          customerMarkerRef.current.setPosition(pos);
        }
      }

      const hasPartner =
        (hasPartnerLocation || Boolean(providerLocation)) &&
        isValidCoordinate(effPartnerLat ?? NaN, effPartnerLng ?? NaN);
      if (hasPartner) {
        const pPos = { lat: effPartnerLat!, lng: effPartnerLng! };
        if (!partnerMarkerRef.current) {
          partnerMarkerRef.current = new gmaps.Marker({
            position: pPos,
            map,
            title: 'Service Partner',
          });
        } else {
          partnerMarkerRef.current.setPosition(pPos);
        }
      }

      if (routeCoordinates && routeCoordinates.length >= 2) {
        const first = routeCoordinates[0];
        const coords =
          first && typeof first === 'object' && 'latitude' in first
            ? (routeCoordinates as Coordinates[]).filter((c) =>
                isValidCoordinate(c.latitude, c.longitude)
              )
            : toGoogleMapCoordinates(routeCoordinates as [number, number][], coordinateFormat);
        const path = coords.map((c) => ({ lat: c.latitude, lng: c.longitude }));
        if (!polylineRef.current) {
          polylineRef.current = new gmaps.Polyline({
            path,
            geodesic: true,
            strokeColor: '#075EE7',
            strokeOpacity: 0.95,
            strokeWeight: 5,
            map,
          });
        } else {
          polylineRef.current.setPath(path);
        }
      }
    }, [
      isPicker,
      effCustomerLat,
      effCustomerLng,
      effPartnerLat,
      effPartnerLng,
      hasPartnerLocation,
      providerLocation,
      routeCoordinates,
      coordinateFormat,
    ]);

    const jumpTo = useCallback(
      (coord: Coordinates, nextZoom?: number, shouldEmit = true) => {
        if (!isValidCoordinate(coord.latitude, coord.longitude)) return;
        const gmap = googleMapInstanceRef.current;
        if (gmap && !useFallbackTiles) {
          if (isPicker) liftPin();
          if (!shouldEmit) suppressNextIdleEmitRef.current = true;
          gmap.panTo({ lat: coord.latitude, lng: coord.longitude });
          if (typeof nextZoom === 'number') {
            gmap.setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoom))));
          }
          return;
        }

        if (isPicker) liftPin();
        setCenter(coord);
        if (typeof nextZoom === 'number') {
          setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(nextZoom))));
        }
        setTimeout(() => {
          if (isPicker) dropPin();
          if (shouldEmit) emitCoords(coord);
        }, 160);
      },
      [useFallbackTiles, isPicker, liftPin, dropPin, emitCoords]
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
          const gmap = googleMapInstanceRef.current;
          if (gmap && !useFallbackTiles) {
            gmap.setZoom(Math.min(MAX_ZOOM, (gmap.getZoom() || zoomRef.current) + 1));
          } else {
            setZoom((z) => Math.min(MAX_ZOOM, z + 1));
          }
        },
        zoomOut: () => {
          const gmap = googleMapInstanceRef.current;
          if (gmap && !useFallbackTiles) {
            gmap.setZoom(Math.max(MIN_ZOOM, (gmap.getZoom() || zoomRef.current) - 1));
          } else {
            setZoom((z) => Math.max(MIN_ZOOM, z - 1));
          }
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
      [onRecenterPress, customerGpsLat, customerGpsLng, effCustomerLat, effCustomerLng, jumpTo, useFallbackTiles]
    );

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

    // Fallback slippy street tiles (used only when API key is missing or restricted on current web host)
    const dragRef = useRef({
      active: false,
      startClientX: 0,
      startClientY: 0,
      startWorldX: 0,
      startWorldY: 0,
      moved: false,
    });

    const tiles = useMemo(() => {
      if (!useFallbackTiles) return [];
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
    }, [useFallbackTiles, zoom, center.latitude, center.longitude, viewport.width, viewport.height]);

    if (!useFallbackTiles) {
      return (
        <View
          testID="google-maps-web-view"
          onLayout={handleLayout}
          style={[styles.pickerContainer, style]}
        >
          {React.createElement('div', {
            ref: mapDomRef,
            style: {
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              width: '100%',
              height: '100%',
            },
          })}

          {isPicker ? (
            <DeliveryCenterPin
              label={centerPinLabel}
              pinLiftAnim={pinLiftAnim}
              shadowScaleAnim={shadowScaleAnim}
            />
          ) : null}
        </View>
      );
    }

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
      if (isPicker) liftPin();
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
      if (isPicker) dropPin();
      if (didMove) {
        emitCoords(centerRef.current);
      }
    };

    const handleWheel = (e: any) => {
      const deltaY = e.nativeEvent?.deltaY ?? e.deltaY ?? 0;
      if (deltaY === 0) return;
      setZoom((z) => (deltaY < 0 ? Math.min(MAX_ZOOM, z + 1) : Math.max(MIN_ZOOM, z - 1)));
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

        {isPicker ? (
          <DeliveryCenterPin
            label={centerPinLabel}
            pinLiftAnim={pinLiftAnim}
            shadowScaleAnim={shadowScaleAnim}
          />
        ) : null}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  pickerContainer: {
    flex: 1,
    minHeight: 260,
    backgroundColor: '#FAFAFA',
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
});

export default GoogleMapView;
