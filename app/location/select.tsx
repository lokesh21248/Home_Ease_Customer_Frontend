/**
 * Interactive Map-Based Location Selection Screen
 * Route: /location/select
 *
 * Features:
 * - Full-bleed interactive map (`GoogleMapView` in `picker` mode) with centered
 *   `Deliver here` house pin & target crosshair
 * - Floating top search card with back button, debounced search autocomplete,
 *   voice/clear action, and dynamic `Delivering to <City>` coverage pill
 * - Floating `Current Location` pill + GPS crosshair button and `+` / `−` zoom controls
 * - Rounded bottom sheet with live AWS backend serviceability verification,
 *   reverse-geocoded street address + edit action, optional Flat / House No. / Landmark
 *   field, `Home` / `Work` / `Other` address tags, and two-line `Confirm Location` CTA
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ChevronLeft, MapPin, Search, X } from 'lucide-react-native';
import Svg, { Circle as SvgCircle, Line as SvgLine } from 'react-native-svg';
import {
  GoogleMapHandle,
  GoogleMapView,
  Coordinates,
} from '../../src/components/map/GoogleMapView';
import { useUserLocation } from '../../src/hooks/useUserLocation';
import { useCart } from '../../src/context/CartContext';
import { CUSTOMER_AUTH_ENABLED } from '../../src/config/features';
import { Typography } from '../../src/constants/theme';
import { Address, bookingApi, userApi } from '../../src/api/client';
import { isValidCoordinate } from '../../src/services/coordinates';
import {
  checkLocationPermission,
  FormattedAddress,
  getCentroidForPincode,
  getCurrentLocation,
  isLocationServicesEnabled,
  PRESET_LOCALITIES,
  requestLocationPermission,
  resolveLocationCoordinates,
  reverseGeocodeLocation,
  searchLocations,
  sendBookingAddressToBackend,
  UserLocationData,
} from '../../src/services/locationService';

type AddressTag = 'Home' | 'Work' | 'Other';
type ServiceStatus = 'checking' | 'serviceable' | 'unserviceable';

const PRIMARY_BLUE = '#075EE7';
const CTA_BLUE = '#155EEF';
const TEXT_DARK = '#0C1734';
const TEXT_MUTED = '#64748B';
const GREEN_TEXT = '#15803D';
const GREEN_DOT = '#16A34A';
const GREEN_BG = '#E6F7EE';
const RED_TEXT = '#DC2626';
const RED_BG = '#FEF2F2';
const BLUE_SOFT_BG = '#EFF6FF';
const BORDER_INPUT = '#D8E0EC';
const FONT = Typography.fontFamily;

// Default initial Hyderabad camera coordinate when user has no saved location yet
const DEFAULT_PICKER_COORDS: Coordinates = {
  latitude: 17.4947,
  longitude: 78.3996,
};

const ADDRESS_TAGS: { key: AddressTag; label: string; emoji: string }[] = [
  { key: 'Home', label: 'Home', emoji: '🏠' },
  { key: 'Work', label: 'Work', emoji: '💼' },
  { key: 'Other', label: 'Other', emoji: '📍' },
];

function buildReadableFullAddress(addr: FormattedAddress | null): string {
  if (!addr) return 'Fetching street address...';

  const segments: string[] = [];
  const pushUnique = (val?: string) => {
    const clean = (val || '').trim();
    if (!clean) return;
    const lower = clean.toLowerCase();
    if (!segments.some((s) => s.toLowerCase() === lower || s.toLowerCase().includes(lower))) {
      segments.push(clean);
    }
  };

  if (addr.addressLine) {
    addr.addressLine.split(',').forEach((part) => pushUnique(part));
  } else {
    pushUnique(addr.houseNumber);
    pushUnique(addr.building);
    pushUnique(addr.street);
    pushUnique(addr.area);
  }

  pushUnique(addr.area);
  pushUnique(addr.city);

  const statePin = [addr.state?.trim(), addr.pincode?.trim()].filter(Boolean).join(' ');
  if (statePin) {
    segments.push(statePin);
  }

  return segments.length > 0 ? segments.join(', ') : addr.formattedAddress || 'Selected location';
}

function inferNearestPresetPincode(coords: Coordinates): string {
  let nearestPin = '';
  let bestDistSq = Infinity;
  for (const p of PRESET_LOCALITIES) {
    const dLat = coords.latitude - p.latitude;
    const dLng = coords.longitude - p.longitude;
    const distSq = dLat * dLat + dLng * dLng;
    // Within ~2.5km radius fallback only when reverse geocoder omits postal code
    if (distSq < 0.00055 && distSq < bestDistSq) {
      bestDistSq = distSq;
      nearestPin = p.pincode;
    }
  }
  return nearestPin;
}

function CrosshairIcon({ color = TEXT_DARK }: { color?: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <SvgCircle cx={12} cy={12} r={7} stroke={color} strokeWidth={1.9} fill="none" />
      <SvgCircle cx={12} cy={12} r={2.2} fill={color} />
      <SvgLine x1={12} y1={2} x2={12} y2={5} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      <SvgLine x1={12} y1={19} x2={12} y2={22} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      <SvgLine x1={2} y1={12} x2={5} y2={12} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
      <SvgLine x1={19} y1={12} x2={22} y2={12} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
    </Svg>
  );
}

export default function LocationSelectScreen() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<GoogleMapHandle>(null);
  const searchInputRef = useRef<TextInputInstance | null>(null);

  const {
    location: savedCoords,
    address: savedAddress,
    selectLocation,
  } = useUserLocation();
  const { cart, setAddress: setCartAddress } = useCart();

  const initialCoords = useMemo<Coordinates>(() => {
    if (savedCoords && isValidCoordinate(savedCoords.latitude, savedCoords.longitude)) {
      return savedCoords;
    }
    if (
      cart.selectedAddress &&
      isValidCoordinate(cart.selectedAddress.lat, cart.selectedAddress.lng)
    ) {
      return {
        latitude: cart.selectedAddress.lat,
        longitude: cart.selectedAddress.lng,
      };
    }
    return DEFAULT_PICKER_COORDS;
  }, [savedCoords, cart.selectedAddress]);

  const [selectedCoords, setSelectedCoords] = useState<Coordinates>(initialCoords);
  const [resolvedAddress, setResolvedAddress] = useState<FormattedAddress | null>(
    savedAddress || null
  );
  const [isReverseGeocoding, setIsReverseGeocoding] = useState<boolean>(!savedAddress);
  const [serviceStatus, setServiceStatus] = useState<ServiceStatus>('checking');
  const [serviceMessage, setServiceMessage] = useState<string>('');

  const [flatLandmark, setFlatLandmark] = useState<string>(
    savedAddress?.houseNumber || ''
  );
  const [addressTag, setAddressTag] = useState<AddressTag>('Home');

  // Search & Autocomplete state
  const [query, setQuery] = useState<string>('');
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [searching, setSearching] = useState<boolean>(false);
  const [searchResults, setSearchResults] = useState<UserLocationData[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<Address[]>([]);

  const [detectingGps, setDetectingGps] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);

  const geocodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const geocodeSeqRef = useRef<number>(0);

  const verifyPinCoverage = useCallback(async (pincode: string, seq?: number) => {
    const cleanPin = (pincode || '').replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      if (seq === undefined || seq === geocodeSeqRef.current) {
        setServiceStatus('unserviceable');
        setServiceMessage('Move pin or search a street with an active 6-digit PIN code.');
      }
      return false;
    }

    if (seq === undefined || seq === geocodeSeqRef.current) {
      setServiceStatus('checking');
    }

    try {
      const res = await bookingApi.checkServiceability(cleanPin);
      if (seq === undefined || seq === geocodeSeqRef.current) {
        setServiceStatus(res.serviceable ? 'serviceable' : 'unserviceable');
        setServiceMessage(
          res.message ||
            (res.serviceable
              ? 'Serviceable Area'
              : `HomeEase is not yet available in PIN ${cleanPin}.`)
        );
        if (res.areaName || res.city) {
          setResolvedAddress((prev) =>
            prev
              ? {
                  ...prev,
                  city: prev.city || res.city || 'Hyderabad',
                  state: prev.state || res.state || 'Telangana',
                  area:
                    prev.area && prev.area !== 'Selected location'
                      ? prev.area
                      : res.areaName || prev.area,
                }
              : prev
          );
        }
      }
      return res.serviceable;
    } catch {
      if (seq === undefined || seq === geocodeSeqRef.current) {
        setServiceStatus('unserviceable');
        setServiceMessage('Unable to verify service availability right now.');
      }
      return false;
    }
  }, []);

  const resolveAndCheckCoordinates = useCallback(
    async (coords: Coordinates) => {
      if (!isValidCoordinate(coords.latitude, coords.longitude)) return;
      const seq = ++geocodeSeqRef.current;
      setIsReverseGeocoding(true);
      setServiceStatus('checking');

      try {
        const rev = await reverseGeocodeLocation(coords);
        if (seq !== geocodeSeqRef.current) return;

        const fallbackPin =
          rev.pincode && /^\d{6}$/.test(rev.pincode)
            ? rev.pincode
            : inferNearestPresetPincode(coords);

        const enriched: FormattedAddress = {
          ...rev,
          pincode: fallbackPin || rev.pincode || '',
        };

        setResolvedAddress(enriched);
        setIsReverseGeocoding(false);
        await verifyPinCoverage(enriched.pincode || '', seq);
      } catch {
        if (seq === geocodeSeqRef.current) {
          setIsReverseGeocoding(false);
          setServiceStatus('unserviceable');
        }
      }
    },
    [verifyPinCoverage]
  );

  // Initial load: verify existing saved location or detect silently if permission already granted
  useEffect(() => {
    let isMounted = true;

    async function bootstrapPicker() {
      if (savedCoords && isValidCoordinate(savedCoords.latitude, savedCoords.longitude)) {
        if (savedAddress?.pincode && /^\d{6}$/.test(savedAddress.pincode)) {
          setIsReverseGeocoding(false);
          void verifyPinCoverage(savedAddress.pincode);
          return;
        }
        await resolveAndCheckCoordinates(savedCoords);
        return;
      }

      // Check if foreground GPS permission is already granted without forcing an OS prompt on mount
      try {
        const perm = await checkLocationPermission();
        if (perm.granted && isMounted) {
          const live = await getCurrentLocation();
          if (live && isMounted && isValidCoordinate(live.latitude, live.longitude)) {
            setSelectedCoords(live);
            mapRef.current?.animateToCoordinate(live, 450);
            await resolveAndCheckCoordinates(live);
            return;
          }
        }
      } catch {
        // Fall through to default camera coordinate resolution
      }

      if (isMounted) {
        await resolveAndCheckCoordinates(initialCoords);
      }
    }

    void bootstrapPicker();

    return () => {
      isMounted = false;
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load saved addresses for quick autocomplete suggestions when authenticated
  useEffect(() => {
    if (!CUSTOMER_AUTH_ENABLED) return;
    let active = true;
    userApi
      .getAddresses()
      .then((list) => {
        if (active && Array.isArray(list)) {
          setSavedAddresses(list);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleMapCoordinatesChange = useCallback(
    (coords: Coordinates) => {
      if (!isValidCoordinate(coords.latitude, coords.longitude)) return;
      setSelectedCoords(coords);
      if (geocodeTimerRef.current) clearTimeout(geocodeTimerRef.current);
      geocodeTimerRef.current = setTimeout(() => {
        void resolveAndCheckCoordinates(coords);
      }, 320);
    },
    [resolveAndCheckCoordinates]
  );

  const handleQueryChange = useCallback((text: string) => {
    setQuery(text);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    // Direct 6-digit PIN search shortcut
    if (/^\d{6}$/.test(trimmed)) {
      setSearching(true);
      searchTimerRef.current = setTimeout(async () => {
        try {
          const check = await bookingApi.checkServiceability(trimmed);
          const preset = PRESET_LOCALITIES.find((p) => p.pincode === trimmed);
          const centroid = preset
            ? { latitude: preset.latitude, longitude: preset.longitude }
            : getCentroidForPincode(trimmed);
          const area = check.areaName || preset?.area || `PIN ${trimmed}`;
          const city = check.city || preset?.city || 'Hyderabad';
          const state = check.state || preset?.state || 'Telangana';
          setSearchResults([
            {
              coordinates: centroid,
              address: {
                formattedAddress: `${area}, ${city}`,
                shortAddress: area,
                area,
                city,
                state,
                pincode: trimmed,
                addressLine: area,
                fullAddress: `${area}, ${city}, ${state} ${trimmed}`,
              },
              isCustomSelected: true,
            },
          ]);
        } catch {
          setSearchResults([]);
        } finally {
          setSearching(false);
        }
      }, 250);
      return;
    }

    setSearching(true);
    searchTimerRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(trimmed);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);
  }, []);

  const handleSelectLocation = async (searchItem: UserLocationData) => {
    Keyboard.dismiss();
    setIsSearchFocused(false);
    setSearching(true);

    const item = await resolveLocationCoordinates(searchItem);
    setSearching(false);

    if (!item || !isValidCoordinate(item.coordinates.latitude, item.coordinates.longitude)) {
      Alert.alert(
        'Address not found on map',
        "We couldn't resolve map coordinates for this address. Try another nearby street or landmark."
      );
      return;
    }

    setQuery('');
    setSearchResults([]);
    setSelectedCoords(item.coordinates);
    mapRef.current?.animateToCoordinate(item.coordinates, 500);

    if (item.address.pincode && /^\d{6}$/.test(item.address.pincode)) {
      const seq = ++geocodeSeqRef.current;
      setResolvedAddress(item.address);
      setIsReverseGeocoding(false);
      await verifyPinCoverage(item.address.pincode, seq);
    } else {
      await resolveAndCheckCoordinates(item.coordinates);
    }
  };

  const handleSelectSavedAddress = async (addr: Address) => {
    Keyboard.dismiss();
    setIsSearchFocused(false);
    setQuery('');

    const cleanPin = (addr.pincode || '').replace(/\D/g, '');
    const targetCoords: Coordinates =
      isValidCoordinate(addr.lat, addr.lng) && (addr.lat !== 0 || addr.lng !== 0)
        ? { latitude: addr.lat, longitude: addr.lng }
        : cleanPin.length === 6
          ? getCentroidForPincode(cleanPin)
          : selectedCoords;

    setSelectedCoords(targetCoords);
    mapRef.current?.animateToCoordinate(targetCoords, 500);

    if (addr.title) {
      const lower = addr.title.toLowerCase();
      if (lower.includes('work')) setAddressTag('Work');
      else if (lower.includes('other')) setAddressTag('Other');
      else setAddressTag('Home');
    }

    const mapped: FormattedAddress = {
      formattedAddress: `${addr.addressLine}, ${addr.city}`,
      shortAddress: addr.title || addr.city,
      area: addr.addressLine,
      city: addr.city || 'Hyderabad',
      state: addr.state || 'Telangana',
      pincode: cleanPin,
      addressLine: addr.addressLine,
      fullAddress: `${addr.addressLine}, ${addr.city}${cleanPin ? ` ${cleanPin}` : ''}`,
    };
    const seq = ++geocodeSeqRef.current;
    setResolvedAddress(mapped);
    setIsReverseGeocoding(false);
    await verifyPinCoverage(cleanPin, seq);
  };

  const handleSelectPreset = async (preset: (typeof PRESET_LOCALITIES)[0]) => {
    Keyboard.dismiss();
    setIsSearchFocused(false);
    setQuery('');
    const coords = { latitude: preset.latitude, longitude: preset.longitude };
    setSelectedCoords(coords);
    mapRef.current?.animateToCoordinate(coords, 500);

    const seq = ++geocodeSeqRef.current;
    const addr: FormattedAddress = {
      formattedAddress: `${preset.area}, ${preset.city}`,
      shortAddress: preset.area,
      area: preset.area,
      city: preset.city,
      state: preset.state,
      pincode: preset.pincode,
      addressLine: preset.name,
      fullAddress: `${preset.name}, ${preset.city}, ${preset.state} ${preset.pincode}`,
    };
    setResolvedAddress(addr);
    setIsReverseGeocoding(false);
    await verifyPinCoverage(preset.pincode, seq);
  };

  const handleUseCurrentLocation = async () => {
    Keyboard.dismiss();
    setIsSearchFocused(false);
    setDetectingGps(true);

    try {
      const servicesOn = await isLocationServicesEnabled();
      if (!servicesOn) {
        Alert.alert(
          'Location Services Disabled',
          'Please enable GPS / Location Services on your device to detect your current location.'
        );
        return;
      }

      let perm = await checkLocationPermission();
      if (!perm.granted) {
        perm = await requestLocationPermission();
      }
      if (!perm.granted) {
        Alert.alert(
          'Location Permission Needed',
          'Allow foreground location access in settings or search your street/area above.'
        );
        return;
      }

      const coords = await getCurrentLocation();
      if (!coords || !isValidCoordinate(coords.latitude, coords.longitude)) {
        Alert.alert(
          'Unable to Detect GPS',
          'Could not acquire a live GPS fix right now. Drag the map pin or search your street above.'
        );
        return;
      }

      setSelectedCoords(coords);
      mapRef.current?.animateToCoordinate(coords, 550);
      await resolveAndCheckCoordinates(coords);
    } finally {
      setDetectingGps(false);
    }
  };

  const handleVoiceOrFocusSearch = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SpeechRec =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'en-IN';
          rec.onresult = (ev: any) => {
            const transcript = ev?.results?.[0]?.[0]?.transcript;
            if (transcript) {
              setIsSearchFocused(true);
              handleQueryChange(String(transcript));
            }
          };
          rec.start();
          return;
        } catch {
          // Fall back to focusing text input
        }
      }
    }
    searchInputRef.current?.focus();
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const handleConfirmLocation = async () => {
    if (confirming || isReverseGeocoding) return;

    const cleanPin = (resolvedAddress?.pincode || '').replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      Alert.alert(
        'PIN Code Required',
        'Please move the pin slightly or search your locality/6-digit PIN code in the search bar so we can verify service coverage.',
        [{ text: 'Search / Enter PIN', onPress: () => searchInputRef.current?.focus() }]
      );
      return;
    }

    setConfirming(true);
    try {
      let allowed = serviceStatus === 'serviceable';
      if (serviceStatus !== 'serviceable') {
        allowed = await verifyPinCoverage(cleanPin);
      }

      if (!allowed) {
        Alert.alert(
          'Location Not Serviceable',
          serviceMessage ||
            `HomeEase does not currently operate in PIN ${cleanPin}. Please choose a serviceable area.`
        );
        return;
      }

      const trimmedFlat = flatLandmark.trim();
      const baseArea =
        resolvedAddress?.area && resolvedAddress.area !== 'Selected location'
          ? resolvedAddress.area
          : resolvedAddress?.shortAddress || `PIN ${cleanPin}`;
      const city = resolvedAddress?.city || 'Hyderabad';
      const state = resolvedAddress?.state || 'Telangana';
      const baseLine = resolvedAddress?.addressLine || baseArea;
      const combinedLine = trimmedFlat ? `${trimmedFlat}, ${baseLine}` : baseLine;

      const finalAddress: FormattedAddress = {
        ...resolvedAddress,
        formattedAddress: `${baseArea}, ${city}`,
        shortAddress: baseArea,
        houseNumber: trimmedFlat || resolvedAddress?.houseNumber,
        area: baseArea,
        city,
        state,
        pincode: cleanPin,
        addressLine: combinedLine,
        fullAddress: `${combinedLine}, ${city}, ${state} ${cleanPin}`,
      };

      const locationPayload: UserLocationData = {
        coordinates: selectedCoords,
        address: finalAddress,
        timestamp: Date.now(),
        isCustomSelected: true,
      };

      await selectLocation(locationPayload);

      setCartAddress({
        id: `map-${selectedCoords.latitude.toFixed(4)}-${selectedCoords.longitude.toFixed(4)}`,
        userId: '',
        title: addressTag,
        addressLine: combinedLine,
        city,
        state,
        pincode: cleanPin,
        lat: selectedCoords.latitude,
        lng: selectedCoords.longitude,
        isDefault: addressTag === 'Home',
      });

      if (CUSTOMER_AUTH_ENABLED) {
        void sendBookingAddressToBackend({
          label: addressTag,
          addressLine: combinedLine,
          city,
          state,
          pincode: cleanPin,
          latitude: selectedCoords.latitude,
          longitude: selectedCoords.longitude,
        });
      }

      handleBack();
    } finally {
      setConfirming(false);
    }
  };

  const displayCity = resolvedAddress?.city || 'Hyderabad';
  const displayFullAddress = useMemo(
    () => buildReadableFullAddress(resolvedAddress),
    [resolvedAddress]
  );

  const showDropdown =
    isSearchFocused &&
    (query.trim().length >= 2 || savedAddresses.length > 0 || PRESET_LOCALITIES.length > 0);

  const isCtaDisabled =
    confirming || isReverseGeocoding || serviceStatus === 'checking';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />

      {/* ─── UPPER INTERACTIVE MAP VIEWPORT ─── */}
      <View style={styles.mapViewport}>
        <GoogleMapView
          ref={mapRef}
          mode="picker"
          initialLat={initialCoords.latitude}
          initialLng={initialCoords.longitude}
          initialZoom={16}
          showCenterPin
          centerPinLabel="Deliver here"
          showControls={false}
          onCoordinatesChange={handleMapCoordinatesChange}
          style={StyleSheet.absoluteFill}
        />

        {/* ─── FLOATING TOP SEARCH CARD ─── */}
        <View
          style={[
            styles.topFloatingWrap,
            { top: Math.max(insets.top, 10) + 8 },
          ]}
        >
          <View style={styles.topSearchCard}>
            <View style={styles.searchRow}>
              <Pressable
                testID="location-back-btn"
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
                onPress={handleBack}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <ChevronLeft size={22} color={TEXT_DARK} strokeWidth={2.2} />
              </Pressable>

              <View style={styles.searchInputBox}>
                <Search size={17} color={TEXT_MUTED} style={styles.searchLeadIcon} />
                <TextInput
                  ref={searchInputRef}
                  testID="location-search-input"
                  style={styles.searchInput}
                  placeholder="Search street, area, or landmark..."
                  placeholderTextColor="#6B7280"
                  value={query}
                  onFocus={() => setIsSearchFocused(true)}
                  onChangeText={handleQueryChange}
                  autoCorrect={false}
                  returnKeyType="search"
                />

                {searching ? (
                  <ActivityIndicator size="small" color={PRIMARY_BLUE} />
                ) : query.length > 0 ? (
                  <Pressable
                    testID="location-search-clear"
                    onPress={() => handleQueryChange('')}
                    hitSlop={8}
                    style={styles.iconActionBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                  >
                    <X size={16} color={TEXT_MUTED} />
                  </Pressable>
                ) : (
                  <View style={styles.micTrailingGroup}>
                    <View style={styles.micDivider} />
                    <Pressable
                      testID="location-voice-btn"
                      onPress={handleVoiceOrFocusSearch}
                      hitSlop={8}
                      style={styles.iconActionBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Voice search"
                    >
                      <Ionicons name="mic-outline" size={18} color="#475569" />
                    </Pressable>
                  </View>
                )}
              </View>
            </View>

            {/* Centered Delivering Coverage Pill */}
            <View
              style={[
                styles.deliveringPill,
                serviceStatus === 'unserviceable' && styles.deliveringPillWarn,
              ]}
            >
              <Ionicons
                name={
                  serviceStatus === 'unserviceable'
                    ? 'alert-circle'
                    : 'checkmark-circle'
                }
                size={14}
                color={serviceStatus === 'unserviceable' ? RED_TEXT : GREEN_DOT}
              />
              <Text
                style={[
                  styles.deliveringPillText,
                  serviceStatus === 'unserviceable' && styles.deliveringPillTextWarn,
                ]}
                numberOfLines={1}
              >
                {serviceStatus === 'unserviceable'
                  ? `Outside coverage${resolvedAddress?.pincode ? ` (${resolvedAddress.pincode})` : ''}`
                  : `Delivering to ${displayCity}`}
              </Text>
            </View>
          </View>

          {/* ─── AUTOCOMPLETE & QUICK LOCALITIES DROPDOWN ─── */}
          {showDropdown ? (
            <View style={styles.dropdownCard} testID="location-search-dropdown">
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={styles.dropdownScroll}
              >
                {query.trim().length >= 2 ? (
                  searching && searchResults.length === 0 ? (
                    <View style={styles.dropdownStateRow}>
                      <ActivityIndicator size="small" color={PRIMARY_BLUE} />
                      <Text style={styles.dropdownStateText}>Searching places...</Text>
                    </View>
                  ) : searchResults.length > 0 ? (
                    searchResults.map((item, idx) => (
                      <Pressable
                        key={`${item.placeId || item.address.formattedAddress}-${idx}`}
                        testID={`location-result-${idx}`}
                        style={({ pressed }) => [
                          styles.dropdownItem,
                          pressed && styles.dropdownItemPressed,
                        ]}
                        onPress={() => void handleSelectLocation(item)}
                        accessibilityRole="button"
                      >
                        <View style={styles.dropdownPinCircle}>
                          <MapPin size={15} color={PRIMARY_BLUE} />
                        </View>
                        <View style={styles.dropdownTextCol}>
                          <Text style={styles.dropdownItemTitle} numberOfLines={1}>
                            {item.address.shortAddress || item.address.area}
                          </Text>
                          <Text style={styles.dropdownItemSub} numberOfLines={1}>
                            {item.address.fullAddress || item.address.formattedAddress}
                          </Text>
                        </View>
                      </Pressable>
                    ))
                  ) : (
                    <View style={styles.dropdownStateRow}>
                      <Text style={styles.dropdownStateText}>
                        No matching streets found. Try a nearby area or 6-digit PIN.
                      </Text>
                    </View>
                  )
                ) : (
                  <>
                    {savedAddresses.length > 0 ? (
                      <>
                        <Text style={styles.dropdownSectionLabel}>SAVED ADDRESSES</Text>
                        {savedAddresses.slice(0, 3).map((addr) => (
                          <Pressable
                            key={addr.id}
                            style={({ pressed }) => [
                              styles.dropdownItem,
                              pressed && styles.dropdownItemPressed,
                            ]}
                            onPress={() => void handleSelectSavedAddress(addr)}
                          >
                            <View style={styles.dropdownPinCircle}>
                              <Ionicons name="bookmark-outline" size={14} color={PRIMARY_BLUE} />
                            </View>
                            <View style={styles.dropdownTextCol}>
                              <Text style={styles.dropdownItemTitle} numberOfLines={1}>
                                {addr.title || 'Saved'}
                              </Text>
                              <Text style={styles.dropdownItemSub} numberOfLines={1}>
                                {addr.addressLine}, {addr.city}{' '}
                                {addr.pincode ? `(${addr.pincode})` : ''}
                              </Text>
                            </View>
                          </Pressable>
                        ))}
                      </>
                    ) : null}

                    <Text style={styles.dropdownSectionLabel}>POPULAR AREAS</Text>
                    {PRESET_LOCALITIES.filter((p) =>
                      ['Kukatpally', 'Gachibowli', 'Banjara Hills', 'Jubilee Hills', 'Madhapur / Hitec City'].includes(
                        p.name
                      )
                    ).map((preset) => (
                      <Pressable
                        key={preset.name}
                        testID={`location-preset-${preset.pincode}`}
                        style={({ pressed }) => [
                          styles.dropdownItem,
                          pressed && styles.dropdownItemPressed,
                        ]}
                        onPress={() => void handleSelectPreset(preset)}
                      >
                        <View style={styles.dropdownPinCircle}>
                          <MapPin size={15} color={PRIMARY_BLUE} />
                        </View>
                        <View style={styles.dropdownTextCol}>
                          <Text style={styles.dropdownItemTitle} numberOfLines={1}>
                            {preset.name}
                          </Text>
                          <Text style={styles.dropdownItemSub} numberOfLines={1}>
                            {preset.city} • {preset.pincode}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </>
                )}
              </ScrollView>
            </View>
          ) : null}
        </View>

        {/* Tap backdrop inside map to dismiss search suggestions cleanly */}
        {isSearchFocused ? (
          <Pressable
            style={styles.mapFocusDismissBackdrop}
            onPress={() => {
              Keyboard.dismiss();
              setIsSearchFocused(false);
            }}
          />
        ) : null}

        {/* ─── FLOATING RIGHT MAP CONTROLS (Current Location + Zoom +/-) ─── */}
        <View style={styles.mapRightControls}>
          <View style={styles.currentLocationRow}>
            <Pressable
              testID="location-current-pill"
              style={({ pressed }) => [
                styles.currentLocPill,
                pressed && styles.controlPressed,
              ]}
              onPress={() => void handleUseCurrentLocation()}
              disabled={detectingGps}
              accessibilityRole="button"
              accessibilityLabel="Use current location"
            >
              <Text style={styles.currentLocPillText}>Current Location</Text>
            </Pressable>

            <Pressable
              testID="location-current-icon-btn"
              style={({ pressed }) => [
                styles.squareMapBtn,
                pressed && styles.controlPressed,
              ]}
              onPress={() => void handleUseCurrentLocation()}
              disabled={detectingGps}
              accessibilityRole="button"
              accessibilityLabel="Center on current GPS location"
            >
              {detectingGps ? (
                <ActivityIndicator size="small" color={PRIMARY_BLUE} />
              ) : (
                <CrosshairIcon color={TEXT_DARK} />
              )}
            </Pressable>
          </View>

          <View style={styles.zoomCard}>
            <Pressable
              testID="location-zoom-in"
              style={({ pressed }) => [
                styles.zoomBtn,
                pressed && styles.controlPressed,
              ]}
              onPress={() => mapRef.current?.zoomIn()}
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
            >
              <Ionicons name="add" size={20} color={TEXT_DARK} />
            </Pressable>
            <View style={styles.zoomDivider} />
            <Pressable
              testID="location-zoom-out"
              style={({ pressed }) => [
                styles.zoomBtn,
                pressed && styles.controlPressed,
              ]}
              onPress={() => mapRef.current?.zoomOut()}
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
            >
              <Ionicons name="remove" size={20} color={TEXT_DARK} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* ─── ROUNDED BOTTOM SHEET: SELECT DELIVERY LOCATION ─── */}
      <View
        testID="location-bottom-sheet"
        style={[
          styles.bottomSheet,
          { paddingBottom: Math.max(insets.bottom, 14) + 6 },
        ]}
      >
        <View style={styles.sheetHandle} />

        <Text style={styles.sheetTitle}>Select Delivery Location</Text>

        {/* Serviceability Badge Pill */}
        <View
          testID="location-serviceability-badge"
          style={[
            styles.serviceBadge,
            serviceStatus === 'serviceable'
              ? styles.serviceBadgeGreen
              : serviceStatus === 'unserviceable'
                ? styles.serviceBadgeRed
                : styles.serviceBadgeBlue,
          ]}
        >
          {serviceStatus === 'checking' || isReverseGeocoding ? (
            <ActivityIndicator size={11} color={PRIMARY_BLUE} />
          ) : (
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    serviceStatus === 'serviceable' ? GREEN_DOT : RED_TEXT,
                },
              ]}
            />
          )}
          <Text
            style={[
              styles.serviceBadgeText,
              serviceStatus === 'serviceable'
                ? styles.serviceBadgeTextGreen
                : serviceStatus === 'unserviceable'
                  ? styles.serviceBadgeTextRed
                  : styles.serviceBadgeTextBlue,
            ]}
          >
            {serviceStatus === 'checking' || isReverseGeocoding
              ? 'Checking Serviceability...'
              : serviceStatus === 'serviceable'
                ? 'Serviceable Area'
                : 'Location Not Serviceable'}
          </Text>
        </View>

        {/* Resolved Street / Area / City / State / PIN + Inline Edit Pencil */}
        <Pressable
          testID="location-resolved-address"
          style={({ pressed }) => [
            styles.addressRow,
            pressed && { opacity: 0.8 },
          ]}
          onPress={() => {
            setIsSearchFocused(true);
            searchInputRef.current?.focus();
          }}
          accessibilityRole="button"
          accessibilityLabel={`Selected address: ${displayFullAddress}. Tap to search or edit.`}
        >
          <Text style={styles.addressText} numberOfLines={2}>
            {isReverseGeocoding ? 'Locating street address...' : displayFullAddress}
            {'\u00A0\u00A0'}
            <Ionicons name="pencil" size={13.5} color="#64748B" />
          </Text>
        </Pressable>

        {/* Optional Doorstep Input */}
        <TextInput
          testID="location-flat-input"
          style={styles.flatInput}
          placeholder="Flat / House No. / Landmark (Optional)"
          placeholderTextColor="#7B8798"
          value={flatLandmark}
          onChangeText={setFlatLandmark}
          returnKeyType="done"
        />

        {/* Home / Work / Other Tag Chips */}
        <View style={styles.tagsRow}>
          {ADDRESS_TAGS.map((tag) => {
            const active = addressTag === tag.key;
            return (
              <Pressable
                key={tag.key}
                testID={`location-tag-${tag.key.toLowerCase()}`}
                style={({ pressed }) => [
                  styles.tagChip,
                  active && styles.tagChipActive,
                  pressed && styles.pressed,
                ]}
                onPress={() => setAddressTag(tag.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${tag.label} address tag`}
              >
                <Text style={[styles.tagChipText, active && styles.tagChipTextActive]}>
                  {tag.label} {tag.emoji}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Primary Two-Line Confirm CTA */}
        <Pressable
          testID="location-confirm-btn"
          style={({ pressed }) => [
            styles.confirmBtn,
            serviceStatus === 'unserviceable' && styles.confirmBtnUnserviceable,
            isCtaDisabled && styles.confirmBtnDisabled,
            pressed && !isCtaDisabled && styles.confirmBtnPressed,
          ]}
          onPress={() => void handleConfirmLocation()}
          disabled={isCtaDisabled}
          accessibilityRole="button"
          accessibilityLabel="Confirm Location, Proceed to choose delivery slot"
        >
          {confirming ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Text style={styles.confirmBtnTitle}>Confirm Location</Text>
              <Text style={styles.confirmBtnSub}>
                Proceed to choose delivery slot
              </Text>
            </>
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#EDF2F7',
  },
  mapViewport: {
    flex: 1,
    position: 'relative',
  },
  topFloatingWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 40,
  },
  topSearchCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 10,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.1,
        shadowRadius: 14,
      },
      android: {
        elevation: 6,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.1,
        shadowRadius: 14,
      },
    }),
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  backBtn: {
    width: 32,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  pressed: {
    opacity: 0.78,
  },
  searchInputBox: {
    flex: 1,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F7FA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 11,
  },
  searchLeadIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontFamily: FONT.regular,
    fontSize: 14,
    color: TEXT_DARK,
    paddingVertical: 0,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  micTrailingGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  micDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 8,
  },
  iconActionBtn: {
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliveringPill: {
    marginTop: 9,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: GREEN_BG,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  deliveringPillWarn: {
    backgroundColor: RED_BG,
  },
  deliveringPillText: {
    fontFamily: FONT.semiBold,
    fontSize: 12,
    color: GREEN_TEXT,
  },
  deliveringPillTextWarn: {
    color: RED_TEXT,
  },
  dropdownCard: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E6ECF5',
    maxHeight: 248,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
    }),
  },
  dropdownScroll: {
    paddingVertical: 6,
  },
  dropdownSectionLabel: {
    fontFamily: FONT.bold,
    fontSize: 10.5,
    color: '#94A3B8',
    letterSpacing: 0.6,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 4,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  dropdownItemPressed: {
    backgroundColor: '#F4F8FF',
  },
  dropdownPinCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: BLUE_SOFT_BG,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dropdownTextCol: {
    flex: 1,
    minWidth: 0,
  },
  dropdownItemTitle: {
    fontFamily: FONT.semiBold,
    fontSize: 13.5,
    color: TEXT_DARK,
  },
  dropdownItemSub: {
    fontFamily: FONT.regular,
    fontSize: 12,
    color: TEXT_MUTED,
    marginTop: 1,
  },
  dropdownStateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 8,
  },
  dropdownStateText: {
    fontFamily: FONT.medium,
    fontSize: 12.5,
    color: TEXT_MUTED,
    textAlign: 'center',
  },
  mapFocusDismissBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 20,
    backgroundColor: 'transparent',
  },
  mapRightControls: {
    position: 'absolute',
    right: 14,
    bottom: 34,
    zIndex: 25,
    alignItems: 'flex-end',
    gap: 10,
  },
  currentLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currentLocPill: {
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F7',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
    }),
  },
  currentLocPillText: {
    fontFamily: FONT.semiBold,
    fontSize: 12.5,
    color: TEXT_DARK,
  },
  squareMapBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EEF2F7',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
    }),
  },
  zoomCard: {
    width: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EEF2F7',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
    }),
  },
  zoomBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
  },
  controlPressed: {
    backgroundColor: '#F1F5F9',
  },
  bottomSheet: {
    marginTop: -20,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    zIndex: 30,
    borderTopWidth: 1,
    borderColor: '#EEF2F7',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 14,
      },
      android: {
        elevation: 10,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 14,
      },
    }),
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D8DEE9',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontFamily: FONT.bold,
    fontSize: 20,
    color: TEXT_DARK,
    letterSpacing: -0.3,
  },
  serviceBadge: {
    marginTop: 8,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 6,
  },
  serviceBadgeGreen: {
    backgroundColor: GREEN_BG,
  },
  serviceBadgeRed: {
    backgroundColor: RED_BG,
  },
  serviceBadgeBlue: {
    backgroundColor: BLUE_SOFT_BG,
  },
  statusDot: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.5,
  },
  serviceBadgeText: {
    fontFamily: FONT.semiBold,
    fontSize: 12,
  },
  serviceBadgeTextGreen: {
    color: GREEN_TEXT,
  },
  serviceBadgeTextRed: {
    color: RED_TEXT,
  },
  serviceBadgeTextBlue: {
    color: PRIMARY_BLUE,
  },
  addressRow: {
    marginTop: 10,
  },
  addressText: {
    fontFamily: FONT.semiBold,
    fontSize: 14.5,
    lineHeight: 21,
    color: TEXT_DARK,
  },
  flatInput: {
    marginTop: 12,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER_INPUT,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    fontFamily: FONT.regular,
    fontSize: 14,
    color: TEXT_DARK,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  tagsRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tagChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER_INPUT,
    backgroundColor: '#FFFFFF',
  },
  tagChipActive: {
    borderColor: PRIMARY_BLUE,
    backgroundColor: BLUE_SOFT_BG,
  },
  tagChipText: {
    fontFamily: FONT.medium,
    fontSize: 13,
    color: TEXT_DARK,
  },
  tagChipTextActive: {
    fontFamily: FONT.bold,
    color: PRIMARY_BLUE,
  },
  confirmBtn: {
    marginTop: 16,
    borderRadius: 14,
    backgroundColor: CTA_BLUE,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 58,
    ...Platform.select({
      ios: {
        shadowColor: CTA_BLUE,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
      },
      android: {
        elevation: 5,
      },
      default: {
        shadowColor: CTA_BLUE,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
      },
    }),
  },
  confirmBtnUnserviceable: {
    backgroundColor: '#64748B',
    shadowOpacity: 0,
    elevation: 0,
  },
  confirmBtnDisabled: {
    opacity: 0.7,
  },
  confirmBtnPressed: {
    opacity: 0.9,
  },
  confirmBtnTitle: {
    fontFamily: FONT.bold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
  confirmBtnSub: {
    fontFamily: FONT.regular,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.86)',
    marginTop: 1,
  },
});
