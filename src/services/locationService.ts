/**
 * Location Service — Manages foreground GPS location, Google Maps geocoding,
 * backend proxy reverse geocoding fallback, bounded caching (24h TTL, 50m delta threshold),
 * local persistence, debounced search, and booking address payload dispatch.
 *
 * NOTE: Live tracking coordinates must remain strictly decoupled from reverse geocoding.
 */

import { Platform, Linking, Alert } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { userApi, BookingAddressRequest, geoApi } from '../api/client';
import {
  getGoogleMapsApiKey,
  hasGoogleMapsAuthFailed,
  loadGoogleMapsWebSdk,
} from '../config/googleMaps';
import { isValidCoordinate } from './coordinates';

export const LOCATION_STORAGE_KEY = '@homeease/saved_location';
export const LOCATION_PERMISSION_ASKED_KEY = '@homeease/location_permission_asked';
export const GEOCODE_CACHE_KEY = '@homeease/geocode_cache_v2';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MIN_DISTANCE_DELTA_METERS = 50; // < 50m delta does not trigger re-geocoding
const MAX_IN_MEMORY_CACHE_ENTRIES = 200;

export interface UserCoordinates {
  latitude: number;
  longitude: number;
}

export interface FormattedAddress {
  formattedAddress: string;   // Short readable label: "Kukatpally, Hyderabad"
  shortAddress: string;       // "Kukatpally"
  houseNumber?: string;       // "Flat 402" or "12-3"
  building?: string;          // "Green Valley Apartments"
  street?: string;            // "Road No 36"
  area: string;               // "Kukatpally" or "Vivekananda Nagar"
  landmark?: string;          // "Near Metro Station"
  city: string;               // "Hyderabad"
  state?: string;             // "Telangana"
  pincode?: string;           // "500072"
  addressLine?: string;       // "Flat 402, Green Valley Apartments"
  fullAddress?: string;       // "Flat 402, Green Valley Apartments, Kukatpally, Hyderabad, Telangana 500072"
}

export interface UserLocationData {
  coordinates: UserCoordinates;
  address: FormattedAddress;
  timestamp?: number;
  isCustomSelected?: boolean;
  /**
   * Set on backend autocomplete results. The backend returns those without a map position
   * (coordinates are NaN until resolved), so resolveLocationCoordinates() must run on selection.
   */
  placeId?: string;
}

export interface PermissionStatusResult {
  granted: boolean;
  canAskAgain: boolean;
  status: Location.PermissionStatus;
}

interface CachedGeocodeEntry {
  latitude: number;
  longitude: number;
  address: FormattedAddress;
  timestamp: number;
}

// In-memory cache map
const memoryCache = new Map<string, CachedGeocodeEntry>();
let isCacheHydrated = false;
// Circuit-breaker when client API key is Android/iOS-SDK-restricted or HTTP-referer-restricted
// (where native Maps SDK works, while raw JS REST fetch to maps.googleapis.com returns REQUEST_DENIED or times out)
let directGoogleRestBlocked = false;

/**
 * Calculates Great-Circle distance between two coordinates in meters (Haversine formula).
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getCoordKey(lat: number, lng: number): string {
  return `${lat.toFixed(4)}_${lng.toFixed(4)}`;
}

async function hydrateCache(): Promise<void> {
  if (isCacheHydrated) return;
  try {
    const raw = await AsyncStorage.getItem(GEOCODE_CACHE_KEY);
    if (raw) {
      const parsed: Record<string, CachedGeocodeEntry> = JSON.parse(raw);
      const now = Date.now();
      for (const [key, entry] of Object.entries(parsed)) {
        if (now - entry.timestamp < CACHE_TTL_MS) {
          memoryCache.set(key, entry);
        }
      }
    }
  } catch (e) {
    console.log('[LocationService] Cache hydration notice:', e);
  } finally {
    isCacheHydrated = true;
  }
}

async function persistCache(): Promise<void> {
  try {
    const obj: Record<string, CachedGeocodeEntry> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
    }
    await AsyncStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(obj));
  } catch (e) {
    console.log('[LocationService] Cache persist notice:', e);
  }
}

/**
 * Look up in-memory / storage cache for an address near these coordinates (< 50m) and not expired.
 */
async function findInCache(lat: number, lng: number): Promise<FormattedAddress | null> {
  await hydrateCache();
  const now = Date.now();

  // 1. Exact quantized grid key hit (~11m)
  const exactKey = getCoordKey(lat, lng);
  const exactMatch = memoryCache.get(exactKey);
  if (exactMatch && now - exactMatch.timestamp < CACHE_TTL_MS) {
    return exactMatch.address;
  }

  // 2. Spatial proximity hit (< 50m delta)
  for (const entry of memoryCache.values()) {
    if (now - entry.timestamp < CACHE_TTL_MS) {
      const dist = calculateDistanceMeters(lat, lng, entry.latitude, entry.longitude);
      if (dist <= MIN_DISTANCE_DELTA_METERS) {
        return entry.address;
      }
    }
  }

  return null;
}

function saveToCache(lat: number, lng: number, address: FormattedAddress): void {
  const key = getCoordKey(lat, lng);
  if (memoryCache.size >= MAX_IN_MEMORY_CACHE_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }

  memoryCache.set(key, {
    latitude: lat,
    longitude: lng,
    address,
    timestamp: Date.now(),
  });

  void persistCache();
}

/**
 * Checks whether device location services (GPS) are enabled.
 */
export async function isLocationServicesEnabled(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return typeof navigator !== 'undefined' && 'geolocation' in navigator;
  }
  try {
    return await Location.hasServicesEnabledAsync();
  } catch {
    return false;
  }
}

/**
 * Ensures device location services are enabled.
 * When `promptUser` is true on Android, triggers the native Google Play Services
 * one-tap "Turn on Location" dialog (`Location.enableNetworkProviderAsync`) in-app.
 */
export async function ensureLocationServicesEnabled(promptUser = false): Promise<boolean> {
  const alreadyEnabled = await isLocationServicesEnabled();
  if (alreadyEnabled) return true;

  if (
    promptUser &&
    Platform.OS === 'android' &&
    typeof Location.enableNetworkProviderAsync === 'function'
  ) {
    try {
      await Location.enableNetworkProviderAsync();
      return await isLocationServicesEnabled();
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Opens system location settings screen on Android or app settings on iOS.
 */
export async function openLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    } catch {
      // Fallback to standard settings
    }
  }
  await Linking.openSettings();
}

/**
 * Prompts user to enable device location with a direct button to Android settings.
 */
export function promptEnableLocationServices(): void {
  Alert.alert(
    'Location Services Disabled',
    'Please turn on device location (GPS) in your phone settings to automatically detect your current doorstep.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open Settings', onPress: () => void openLocationSettings() },
    ]
  );
}

/**
 * Request foreground location permission.
 * Does not block app if user denies.
 */
export async function requestLocationPermission(): Promise<PermissionStatusResult> {
  try {
    await AsyncStorage.setItem(LOCATION_PERMISSION_ASKED_KEY, 'true');
    const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
    return {
      granted: status === Location.PermissionStatus.GRANTED,
      canAskAgain,
      status,
    };
  } catch (error) {
    console.log('[LocationService] requestLocationPermission notice:', error);
    return {
      granted: false,
      canAskAgain: true,
      status: Location.PermissionStatus.DENIED,
    };
  }
}

/**
 * Check existing foreground location permission without prompting the user.
 */
export async function checkLocationPermission(): Promise<PermissionStatusResult> {
  try {
    const { status, canAskAgain } = await Location.getForegroundPermissionsAsync();
    return {
      granted: status === Location.PermissionStatus.GRANTED,
      canAskAgain,
      status,
    };
  } catch (error) {
    console.log('[LocationService] checkLocationPermission notice:', error);
    return {
      granted: false,
      canAskAgain: true,
      status: Location.PermissionStatus.UNDETERMINED,
    };
  }
}

/**
 * Has the app previously requested permission?
 */
export async function hasRequestedPermissionBefore(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(LOCATION_PERMISSION_ASKED_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

/**
 * Get current GPS coordinates once using balanced accuracy.
 * Verifies location services (optionally prompting Android Google Play Services dialog)
 * and falls back cleanly without spamming logs when GPS is turned off.
 */
export async function getCurrentLocation(options?: {
  promptToEnable?: boolean;
  silentIfDisabled?: boolean;
}): Promise<UserCoordinates | null> {
  try {
    const servicesEnabled = await ensureLocationServicesEnabled(
      Boolean(options?.promptToEnable)
    );
    if (!servicesEnabled) {
      // Try cached OS last-known fix quietly before returning null
      try {
        const cachedPos = await Location.getLastKnownPositionAsync();
        if (
          cachedPos &&
          isValidCoordinate(cachedPos.coords.latitude, cachedPos.coords.longitude)
        ) {
          return {
            latitude: cachedPos.coords.latitude,
            longitude: cachedPos.coords.longitude,
          };
        }
      } catch {
        // Ignore when provider is disabled
      }
      return null;
    }

    let position: Location.LocationObject | null = null;
    try {
      position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
    } catch {
      // Fallback to last known position if fresh fix times out or indoor signal is weak
      position = await Location.getLastKnownPositionAsync();
    }

    if (
      !position ||
      !isValidCoordinate(position.coords.latitude, position.coords.longitude)
    ) {
      return null;
    }
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch {
    return null;
  }
}

// Preset localities for Hyderabad with validated pincodes & accurate centroid coordinates
export const PRESET_LOCALITIES: {
  name: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
}[] = [
  {
    name: 'Alwal, Bolarum',
    area: 'Alwal',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500010',
    latitude: 17.5028,
    longitude: 78.5078,
  },
  {
    name: 'Bolarum',
    area: 'Bolarum',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500010',
    latitude: 17.5288,
    longitude: 78.5042,
  },
  {
    name: 'Kukatpally',
    area: 'Kukatpally',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    latitude: 17.4947,
    longitude: 78.3996,
  },
  {
    name: 'Vivekananda Nagar, Kukatpally',
    area: 'Vivekananda Nagar',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500072',
    latitude: 17.4947,
    longitude: 78.3996,
  },
  {
    name: 'Jubilee Hills',
    area: 'Jubilee Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500033',
    latitude: 17.4319,
    longitude: 78.4073,
  },
  {
    name: 'Gachibowli',
    area: 'Gachibowli',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500032',
    latitude: 17.4401,
    longitude: 78.3489,
  },
  {
    name: 'Madhapur / Hitec City',
    area: 'Madhapur',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500081',
    latitude: 17.4485,
    longitude: 78.3748,
  },
  {
    name: 'Banjara Hills',
    area: 'Banjara Hills',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500034',
    latitude: 17.4156,
    longitude: 78.435,
  },
  {
    name: 'Kondapur',
    area: 'Kondapur',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500084',
    latitude: 17.4699,
    longitude: 78.3578,
  },
  {
    name: 'Secunderabad',
    area: 'Secunderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500003',
    latitude: 17.4399,
    longitude: 78.4983,
  },
  {
    name: 'Ameerpet',
    area: 'Ameerpet',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500016',
    latitude: 17.4375,
    longitude: 78.4482,
  },
  {
    name: 'Begumpet',
    area: 'Begumpet',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500016',
    latitude: 17.444,
    longitude: 78.468,
  },
];

export function getCentroidForPincode(pincode: string): { latitude: number; longitude: number } {
  const clean = (pincode || '').replace(/\D/g, '');
  const matched = PRESET_LOCALITIES.find((p) => p.pincode === clean);
  if (matched) {
    return { latitude: matched.latitude, longitude: matched.longitude };
  }
  if (clean === '500010') return { latitude: 17.5028, longitude: 78.5078 };
  if (clean === '500072') return { latitude: 17.4947, longitude: 78.3996 };
  if (clean === '500104') return { latitude: 17.4485, longitude: 78.3748 };
  return { latitude: 17.4485, longitude: 78.3748 };
}

/**
 * True when the point is one of the app's built-in area points (preset localities and PIN-code centroids,
 * including the default). Those only help browsing: they are never a customer's doorstep, so a booking must
 * not use them as its service address.
 */
export function isPlaceholderCoordinate(latitude: number, longitude: number): boolean {
  const builtIn = [...PRESET_LOCALITIES, ...['500010', '500072', '500104'].map(getCentroidForPincode)];
  return builtIn.some(
    (point) => Math.abs(point.latitude - latitude) < 1e-6 && Math.abs(point.longitude - longitude) < 1e-6,
  );
}

function parseGoogleAddressComponents(
  components: any[],
  formattedFallback?: string
): FormattedAddress {
  let houseNumber = '';
  let street = '';
  let sublocality = '';
  let locality = '';
  let administrativeArea = '';
  let pincode = '';

  for (const c of components || []) {
    const types: string[] = c.types || [];
    const longName: string = c.long_name || c.longText || '';
    if (types.includes('street_number') || types.includes('premise')) {
      if (!houseNumber) houseNumber = longName;
    } else if (types.includes('route')) {
      street = longName;
    } else if (
      types.includes('sublocality') ||
      types.includes('sublocality_level_1') ||
      types.includes('neighborhood')
    ) {
      if (!sublocality) sublocality = longName;
    } else if (types.includes('locality')) {
      locality = longName;
    } else if (types.includes('administrative_area_level_2') && !locality) {
      locality = longName;
    } else if (types.includes('administrative_area_level_1')) {
      administrativeArea = longName;
    } else if (types.includes('postal_code')) {
      const cleaned = longName.replace(/\D/g, '');
      if (cleaned.length === 6) pincode = cleaned;
    }
  }

  const area =
    sublocality ||
    street ||
    locality ||
    formattedFallback?.split(',')[0]?.trim() ||
    'Selected location';
  const city = locality || sublocality || 'Hyderabad';
  const state = administrativeArea || 'Telangana';

  const lineParts = [houseNumber, street, area].filter(Boolean);
  const addressLine = lineParts.length > 0 ? lineParts.join(', ') : area || city;

  let formattedAddress = '';
  if (area && city && area.toLowerCase() !== city.toLowerCase()) {
    formattedAddress = `${area}, ${city}`;
  } else if (area) {
    formattedAddress = area;
  } else {
    formattedAddress = city || 'Current location';
  }

  const fullParts = [addressLine, city, state, pincode].filter(Boolean);
  const fullAddress = formattedFallback || fullParts.join(', ');

  return {
    formattedAddress,
    shortAddress: area || city,
    houseNumber,
    street,
    area,
    city,
    state,
    pincode,
    addressLine,
    fullAddress,
  };
}

/**
 * Reverse geocodes coordinates using Google Maps Geocoding API (JS SDK on Web, REST on Native).
 */
async function googleReverseGeocode(lat: number, lng: number): Promise<FormattedAddress | null> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return null;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && !hasGoogleMapsAuthFailed()) {
    try {
      const gmaps = await loadGoogleMapsWebSdk(apiKey);
      if (gmaps?.Geocoder) {
        const geocoder = new gmaps.Geocoder();
        const webResult = await new Promise<FormattedAddress | null>((resolve) => {
          geocoder.geocode({ location: { lat, lng } }, (results: any[], status: string) => {
            if (status === 'OK' && Array.isArray(results) && results.length > 0) {
              resolve(
                parseGoogleAddressComponents(
                  results[0].address_components || [],
                  results[0].formatted_address
                )
              );
            } else {
              resolve(null);
            }
          });
        });
        if (webResult) return webResult;
      }
    } catch {
      // Fall through to REST or backend proxy if Web Maps JS Geocoder is unavailable
    }
  }

  if (directGoogleRestBlocked) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2200);

  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${apiKey}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (!res.ok) return null;
    const data = await res.json();
    if (data.status === 'REQUEST_DENIED' || data.status === 'OVER_QUERY_LIMIT') {
      directGoogleRestBlocked = true;
      return null;
    }
    if (data.status !== 'OK' || !data.results || data.results.length === 0) return null;

    const first = data.results[0];
    return parseGoogleAddressComponents(
      first.address_components || [],
      first.formatted_address
    );
  } catch {
    clearTimeout(timeoutId);
    // Avoid repeated 2.2s stalls and canceled-fetch log spam when mobile network or key restriction blocks direct REST geocoding
    directGoogleRestBlocked = true;
    return null;
  }
}

/**
 * Searches places/locations using Google Maps Places/Geocoding API if key is configured.
 */
async function googleSearchLocations(query: string): Promise<UserLocationData[]> {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return [];

  if (Platform.OS === 'web' && typeof window !== 'undefined' && !hasGoogleMapsAuthFailed()) {
    try {
      const gmaps = await loadGoogleMapsWebSdk(apiKey);
      if (gmaps?.places?.AutocompleteService) {
        const service = new gmaps.places.AutocompleteService();
        const predictions = await new Promise<any[]>((resolve) => {
          service.getPlacePredictions(
            { input: query, componentRestrictions: { country: 'in' } },
            (preds: any[], status: string) => {
              if (status === 'OK' && Array.isArray(preds)) resolve(preds.slice(0, 5));
              else resolve([]);
            }
          );
        });
        if (predictions.length > 0) {
          return predictions.map((pred) => {
            const mainText =
              pred.structured_formatting?.main_text ||
              pred.description?.split(',')[0] ||
              'Selected location';
            const secondaryText = pred.structured_formatting?.secondary_text || 'Hyderabad';
            return {
              coordinates: { latitude: NaN, longitude: NaN },
              placeId: `gmaps:${pred.place_id}`,
              address: {
                formattedAddress: `${mainText}, ${secondaryText}`,
                shortAddress: mainText,
                houseNumber: '',
                building: '',
                street: '',
                area: mainText,
                city: 'Hyderabad',
                state: 'Telangana',
                pincode: '',
                addressLine: mainText,
                fullAddress: pred.description || `${mainText}, ${secondaryText}`,
              },
              isCustomSelected: true,
            };
          });
        }
      }
    } catch {
      // Fall through to REST geocoding or backend search proxy
    }
  }

  if (directGoogleRestBlocked) {
    return [];
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2200);

  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${apiKey}`,
      { signal: controller.signal }
    );
    clearTimeout(timeoutId);

    if (!res.ok) return [];
    const data = await res.json();
    if (data.status === 'REQUEST_DENIED' || data.status === 'OVER_QUERY_LIMIT') {
      directGoogleRestBlocked = true;
      return [];
    }
    if (data.status !== 'OK' || !data.results) return [];

    return data.results.slice(0, 5).map((item: any) => {
      const parsed = parseGoogleAddressComponents(
        item.address_components || [],
        item.formatted_address
      );
      return {
        coordinates: {
          latitude: item.geometry.location.lat,
          longitude: item.geometry.location.lng,
        },
        address: parsed,
        isCustomSelected: true,
      };
    });
  } catch {
    clearTimeout(timeoutId);
    directGoogleRestBlocked = true;
    return [];
  }
}

/**
 * Reverse geocodes coordinates with priority:
 * 1. Cache hit (quantized key or < 50m distance delta, 24h TTL)
 * 2. Google Maps Geocoding API (client direct with 5s timeout)
 * 3. Backend Proxy API /api/v1/geo/reverse
 * 4. Native expo-location reverse geocoder
 */
export async function reverseGeocodeLocation(coords: UserCoordinates): Promise<FormattedAddress> {
  if (!isValidCoordinate(coords.latitude, coords.longitude)) {
    return {
      formattedAddress: 'Selected location',
      shortAddress: 'Selected location',
      area: 'Selected location',
      city: '',
      state: '',
      pincode: '',
      addressLine: 'Invalid coordinates',
      fullAddress: 'Invalid coordinates',
    };
  }

  // 1. Check in-memory / storage cache
  const cached = await findInCache(coords.latitude, coords.longitude);
  if (cached) {
    return cached;
  }

  // 2. On Web, prefer loaded Google Maps JS SDK Geocoder first
  if (Platform.OS === 'web') {
    const webGoogleResult = await googleReverseGeocode(coords.latitude, coords.longitude);
    if (webGoogleResult) {
      saveToCache(coords.latitude, coords.longitude, webGoogleResult);
      return webGoogleResult;
    }
  }

  // 3. Backend Proxy reverse geocode (Spring Boot GeoService with server cache; works without device GPS)
  try {
    const backendPlace = await geoApi.reverseGeocode(coords.latitude, coords.longitude);
    if (backendPlace) {
      const road = backendPlace.address?.road || '';
      const suburb = backendPlace.address?.suburb || '';
      const city = backendPlace.address?.city || 'Hyderabad';
      const state = backendPlace.address?.state || 'Telangana';
      const rawPostcode = backendPlace.address?.postcode || '';
      const pincode = rawPostcode.replace(/\D/g, '').length === 6 ? rawPostcode.replace(/\D/g, '') : '';
      const houseNumber = backendPlace.address?.houseNumber || '';

      const area = suburb || road || city || 'Selected location';
      const lineParts = [houseNumber, road, area].filter(Boolean);
      const addressLine = lineParts.length > 0 ? lineParts.join(', ') : area || city;

      let formattedAddress = '';
      if (area && city && area.toLowerCase() !== city.toLowerCase()) {
        formattedAddress = `${area}, ${city}`;
      } else if (area) {
        formattedAddress = area;
      } else {
        formattedAddress = city || 'Current location';
      }

      const fullAddress = backendPlace.displayName || [addressLine, city, state, pincode].filter(Boolean).join(', ');

      const resolved: FormattedAddress = {
        formattedAddress,
        shortAddress: area || city,
        houseNumber,
        street: road,
        area,
        city,
        state,
        pincode,
        addressLine,
        fullAddress,
      };

      saveToCache(coords.latitude, coords.longitude, resolved);
      return resolved;
    }
  } catch {
    // Fall through to native OS geocoder
  }

  // 4. Native expo-location fallback (uses OS Geocoder; works with foreground permission even when GPS toggle is off)
  if (Platform.OS !== 'web') {
    try {
      const perm = await checkLocationPermission();
      if (perm.granted) {
        const results = await Location.reverseGeocodeAsync({
          latitude: coords.latitude,
          longitude: coords.longitude,
        });

        if (results && results.length > 0) {
          const item = results[0];

          const street = item.street || '';
          const streetNumber = item.streetNumber || '';
          const name = item.name || '';
          const district = item.district || '';
          const subregion = item.subregion || '';
          const city = item.city || district || subregion || 'Hyderabad';
          const state = item.region || 'Telangana';
          const rawPincode = item.postalCode || '';
          const pincode = rawPincode.replace(/\D/g, '').length === 6 ? rawPincode.replace(/\D/g, '') : '';

          const houseNumber = streetNumber || (name && /^\d+/.test(name) ? name : '');
          const building = name && name !== houseNumber && name !== street ? name : '';
          const area = district || subregion || (name && !/^\d+/.test(name) ? name : '') || street || city;

          const lineParts = [houseNumber, building, street, area].filter(Boolean);
          const addressLine = lineParts.length > 0 ? lineParts.join(', ') : area || city;

          let formattedAddress = '';
          if (area && city && area.toLowerCase() !== city.toLowerCase()) {
            formattedAddress = `${area}, ${city}`;
          } else if (area) {
            formattedAddress = area;
          } else if (city) {
            formattedAddress = city;
          } else {
            formattedAddress = 'Current location';
          }

          const fullParts = [addressLine, city, state, pincode].filter(Boolean);
          const fullAddress = fullParts.join(', ');

          const resolved: FormattedAddress = {
            formattedAddress,
            shortAddress: area || city || 'Current location',
            houseNumber,
            building,
            street,
            area: area || city || 'Current location',
            city,
            state,
            pincode,
            addressLine,
            fullAddress,
          };

          saveToCache(coords.latitude, coords.longitude, resolved);
          return resolved;
        }
      }
    } catch {
      // Ignore native OS geocoder errors
    }

    // 5. Final fallback: direct Google REST Geocoding if unrestricted key is configured
    const nativeGoogleResult = await googleReverseGeocode(coords.latitude, coords.longitude);
    if (nativeGoogleResult) {
      saveToCache(coords.latitude, coords.longitude, nativeGoogleResult);
      return nativeGoogleResult;
    }
  }

  const coordinateLabel = `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
  return {
    formattedAddress: 'Selected location',
    shortAddress: 'Selected location',
    area: 'Selected location',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '',
    addressLine: coordinateLabel,
    fullAddress: `Coordinates: ${coordinateLabel}`,
  };
}

/**
 * Read saved location from AsyncStorage.
 */
export async function getSavedLocation(): Promise<UserLocationData | null> {
  try {
    const raw = await AsyncStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as UserLocationData;
  } catch (error) {
    console.log('[LocationService] getSavedLocation error:', error);
    return null;
  }
}

/**
 * Persist selected location and address locally in AsyncStorage.
 */
export async function saveSelectedLocation(data: UserLocationData): Promise<void> {
  try {
    await AsyncStorage.setItem(
      LOCATION_STORAGE_KEY,
      JSON.stringify({
        ...data,
        timestamp: Date.now(),
      })
    );
  } catch (error) {
    console.log('[LocationService] saveSelectedLocation error:', error);
  }
}

/**
 * Search locations by text query (debounced 300ms by caller or helper).
 * Supports Kukatpally, Jubilee Hills, Gachibowli, Hyderabad, etc.
 */
export async function searchLocations(query: string): Promise<UserLocationData[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const results: UserLocationData[] = [];
  const seenNames = new Set<string>();

  // 1. On Web, prefer Google Maps JS Places Autocomplete first
  if (Platform.OS === 'web') {
    const googleResults = await googleSearchLocations(trimmed);
    if (googleResults.length > 0) {
      return googleResults;
    }
  }

  // 2. Query backend search proxy
  try {
    const backendResults = await geoApi.search(trimmed, 5);
    for (const item of backendResults) {
      const title = item.address?.road || item.address?.suburb || item.displayName.split(',')[0];
      const area =
        item.address?.suburb ||
        item.address?.road ||
        item.address?.city ||
        item.displayName.split(',')[0] ||
        'Selected location';
      const city = item.address?.city || 'Hyderabad';
      const state = item.address?.state || 'Telangana';
      const rawPostcode = item.address?.postcode || '';
      const pincode = rawPostcode.replace(/\D/g, '').length === 6 ? rawPostcode.replace(/\D/g, '') : '';
      const formattedAddress = `${area}, ${city}`;

      if (!seenNames.has(item.displayName.toLowerCase())) {
        seenNames.add(item.displayName.toLowerCase());
        // Autocomplete results have no map position. Never substitute one: NaN marks "not resolved yet"
        // and resolveLocationCoordinates() fetches the real position when the user selects the result.
        const itemLat = Number(item.lat);
        const itemLon = Number(item.lon);
        results.push({
          coordinates: {
            latitude: Number.isFinite(itemLat) ? itemLat : NaN,
            longitude: Number.isFinite(itemLon) ? itemLon : NaN,
          },
          placeId: item.placeId || undefined,
          address: {
            formattedAddress,
            shortAddress: title || area,
            houseNumber: '',
            building: '',
            street: item.address?.road || '',
            area,
            city,
            state,
            pincode,
            addressLine: title,
            fullAddress: item.displayName,
          },
          isCustomSelected: true,
        });
      }
    }
  } catch (err) {
    console.log('[LocationService] Backend search notice:', err);
  }

  // 3. Fallback to native OS geocoder (works with foreground permission even if GPS hardware is off)
  if (Platform.OS !== 'web' && results.length < 3 && trimmed.length >= 3) {
    try {
      const perm = await checkLocationPermission();
      if (perm.granted) {
        const geoResults = await Location.geocodeAsync(trimmed);
        for (const geo of geoResults.slice(0, 3)) {
          const rev = await reverseGeocodeLocation({
            latitude: geo.latitude,
            longitude: geo.longitude,
          });
          if (!seenNames.has(rev.formattedAddress.toLowerCase())) {
            seenNames.add(rev.formattedAddress.toLowerCase());
            results.push({
              coordinates: {
                latitude: geo.latitude,
                longitude: geo.longitude,
              },
              address: rev,
              isCustomSelected: true,
            });
          }
        }
      }
    } catch {
      // Keep existing results
    }
  }

  // 4. Final fallback on Native: direct Google REST search if unrestricted key is configured
  if (Platform.OS !== 'web' && results.length === 0) {
    const nativeGoogleResults = await googleSearchLocations(trimmed);
    if (nativeGoogleResults.length > 0) {
      return nativeGoogleResults;
    }
  }

  return results;
}

/**
 * Returns the search result with a real map position, or null when none can be found.
 * Results that already carry valid coordinates are returned unchanged. Backend autocomplete results
 * are resolved once through /geo/place-detail. A position is never guessed or defaulted: callers must
 * tell the customer to pick another result or use their current location when this returns null.
 */
export async function resolveLocationCoordinates(item: UserLocationData): Promise<UserLocationData | null> {
  if (isValidCoordinate(item.coordinates?.latitude, item.coordinates?.longitude)) return item;
  if (!item.placeId) return null;

  if (
    Platform.OS === 'web' &&
    item.placeId.startsWith('gmaps:') &&
    typeof window !== 'undefined' &&
    !hasGoogleMapsAuthFailed()
  ) {
    const rawPlaceId = item.placeId.slice('gmaps:'.length);
    try {
      const gmaps = await loadGoogleMapsWebSdk();
      if (gmaps?.Geocoder) {
        const geocoder = new gmaps.Geocoder();
        const resolved = await new Promise<UserLocationData | null>((resolve) => {
          geocoder.geocode({ placeId: rawPlaceId }, (results: any[], status: string) => {
            if (status === 'OK' && Array.isArray(results) && results[0]?.geometry?.location) {
              const loc = results[0].geometry.location;
              const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
              const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
              if (isValidCoordinate(lat, lng)) {
                const parsed = parseGoogleAddressComponents(
                  results[0].address_components || [],
                  results[0].formatted_address
                );
                resolve({
                  ...item,
                  coordinates: { latitude: lat, longitude: lng },
                  address: {
                    ...item.address,
                    ...parsed,
                    shortAddress: item.address.shortAddress || parsed.shortAddress,
                  },
                });
                return;
              }
            }
            resolve(null);
          });
        });
        if (resolved) return resolved;
      }
    } catch {
      // Fall back to backend placeDetail if needed
    }
  }

  const detail = await geoApi.placeDetail(item.placeId.replace(/^gmaps:/, ''));
  if (!detail || !isValidCoordinate(detail.lat, detail.lon)) return null;
  return { ...item, coordinates: { latitude: detail.lat, longitude: detail.lon } };
}

/**
 * Send customer booking address to backend.
 * POST /api/users/me/addresses
 * Only called when explicitly selecting/confirming a booking address.
 * Never called for continuous GPS uploads.
 */
export async function sendBookingAddressToBackend(payload: BookingAddressRequest): Promise<any> {
  try {
    return await userApi.saveBookingAddress(payload);
  } catch (error: any) {
    if (error?.status !== 401 && error?.status !== 403) {
      console.log('[LocationService] saveBookingAddress notice:', error?.message);
    }
    try {
      return await userApi.addAddress({
        title: payload.label || 'Current Location',
        addressLine: payload.addressLine,
        city: payload.city,
        pincode: payload.pincode,
        lat: payload.latitude,
        lng: payload.longitude,
        isDefault: false,
      });
    } catch (fallbackErr: any) {
      if (fallbackErr?.status !== 401 && fallbackErr?.status !== 403) {
        console.log('[LocationService] addAddress fallback notice:', fallbackErr);
      }
      return null;
    }
  }
}
