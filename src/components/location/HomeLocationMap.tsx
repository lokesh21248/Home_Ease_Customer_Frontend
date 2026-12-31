import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { PROVIDER_GOOGLE } from 'react-native-maps';
import { ArrowLeft, LocateFixed, MapPin, Search, X } from 'lucide-react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUserLocation } from '../../hooks/useUserLocation';
import { useCart } from '../../context/CartContext';
import { bookingApi } from '../../api/client';
import { isValidCoordinate } from '../../services/coordinates';
import { MINIMAL_LIGHT_MAP_STYLE } from '../../constants/mapStyle';
import {
  getCurrentLocation, requestLocationPermission, resolveLocationCoordinates, reverseGeocodeLocation,
  searchLocations, type UserCoordinates, type UserLocationData,
} from '../../services/locationService';

const blue = '#095BF5';
// Starting viewport only. Never treat the city center as a customer's address.
const city = { latitude: 17.385, longitude: 78.4867 };
function region(point: UserCoordinates, zoom = 0.004) {
  return { latitude: point.latitude, longitude: point.longitude, latitudeDelta: zoom, longitudeDelta: zoom };
}

export default function HomeLocationMap() {
  const { expectedPincode } = useLocalSearchParams<{ expectedPincode?: string }>();
  const requiredPincode = typeof expectedPincode === 'string' ? expectedPincode.replace(/\D/g, '') : '';
  const { location, selectLocation } = useUserLocation();
  const { setAddress } = useCart();
  const insets = useSafeAreaInsets();
  const [initial] = useState(() => location && isValidCoordinate(location.latitude, location.longitude) ? location : null);
  const map = useRef<MapView>(null);
  const touched = useRef(Boolean(initial));
  const version = useRef(0);
  const saving = useRef(false);
  const resolvedVersion = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserLocationData[]>([]);
  const [searching, setSearching] = useState(false);
  const [candidate, setCandidate] = useState<UserLocationData | null>(null);
  const [status, setStatus] = useState('Move the map or search for your address.');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savingUI, setSavingUI] = useState(false);
  const point = useRef(initial);

  useEffect(() => () => {
    version.current++;
    clearTimeout(timer.current);
  }, []);

  const term = query.trim();
  useEffect(() => {
    let current = true;
    setResults([]);
    setSearching(term.length >= 2);
    if (term.length < 2) return;
    const delay = setTimeout(async () => {
      try {
        const list = await searchLocations(term);
        if (current) setResults(list);
      } catch {
        if (current) setResults([]);
      } finally {
        if (current) setSearching(false);
      }
    }, 320);
    return () => { current = false; clearTimeout(delay); };
  }, [term]);

  function invalidate() {
    clearTimeout(timer.current);
    version.current++;
    setCandidate(null);
    setError('');
    setBusy(false);
    return version.current;
  }

  function settle({ latitude, longitude }: UserCoordinates) {
    if (!touched.current || saving.current) return;
    const id = invalidate();
    const coords = { latitude, longitude };
    point.current = coords;
    setBusy(true);
    setStatus('Finding your address…');
    timer.current = setTimeout(async () => {
      try {
        const address = await reverseGeocodeLocation(coords, { precise: true });
        if (version.current !== id) return;
        if (!/^\d{6}$/.test(address.pincode || '')) {
          setError('No PIN code found. Move the pin or enter the PIN manually.');
          return;
        }
        if (requiredPincode && address.pincode !== requiredPincode) {
          setError(`This map point belongs to PIN ${address.pincode}, not the PIN ${requiredPincode} you entered. Move the pin inside your PIN-code area.`);
          return;
        }
        resolvedVersion.current = id;
        setCandidate({ coordinates: coords, address, isCustomSelected: true });
      } catch {
        if (version.current === id) setError('Could not find this address. Check your connection.');
      } finally {
        if (version.current === id) setBusy(false);
      }
    }, 400);
  }

  function moveTo(coords: UserCoordinates) {
    touched.current = true;
    map.current?.animateToRegion(region(coords), 300);
    settle(coords);
  }

  async function locate(result?: UserLocationData) {
    Keyboard.dismiss();
    setQuery('');
    const id = invalidate();
    setBusy(true);
    setStatus(result ? 'Finding this place…' : 'Finding your location…');
    try {
      const coords = result
        ? (await resolveLocationCoordinates(result))?.coordinates
        : (await requestLocationPermission()).granted ? await getCurrentLocation() : null;
      if (id !== version.current) return;
      if (!coords || !isValidCoordinate(coords.latitude, coords.longitude)) throw new Error();
      moveTo(coords);
    } catch {
      if (id !== version.current) return;
      setBusy(false);
      setStatus('Move the map or search for your address.');
      Alert.alert(result ? 'Place unavailable' : 'GPS unavailable', 'Search for an area or drag the map to choose your location.');
      if (point.current) settle(point.current);
    }
  }

  async function confirm() {
    if (!candidate || resolvedVersion.current !== version.current || saving.current || !candidate.address.pincode) return;
    const { address, coordinates } = candidate;
    const pin = candidate.address.pincode;
    if (requiredPincode && pin !== requiredPincode) {
      setError(`Selected location does not match PIN ${requiredPincode}. Please move the map pin.`);
      return;
    }
    saving.current = true;
    setSavingUI(true);
    const id = version.current;
    try {
      const check = await bookingApi.checkServiceability(pin);
      if (id !== version.current) return;
      if (!check.serviceable) {
        setError(check.message || 'Service is unavailable here. Choose another area.');
        return;
      }
      await selectLocation({ ...candidate, timestamp: Date.now() });
      setAddress({
        id: 'custom-' + coordinates.latitude + '-' + coordinates.longitude,
        userId: '', title: address.shortAddress || address.area,
        addressLine: address.addressLine || address.formattedAddress,
        city: address.city, state: address.state || '', pincode: pin,
        lat: coordinates.latitude, lng: coordinates.longitude, isDefault: false,
      });
      if (id === version.current) router.back();
    } catch {
      if (id === version.current) setError('Could not verify availability. Please try again.');
    } finally {
      saving.current = false;
      if (id === version.current) setSavingUI(false);
    }
  }

  const address = candidate?.address;
  const retry = Boolean(error && !candidate && point.current);
  const disabled = !ready || (!candidate && !retry) || savingUI || busy;
  const details = [address?.addressLine || address?.formattedAddress, address?.city, address?.pincode]
    .filter((value, index, parts) => value && !parts.slice(0, index).some(part => part?.includes(value)))
    .join(', ');
  return (
    <View style={[s.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 10) }]}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.icon} onPress={() => router.back()}>
          <ArrowLeft size={22} color="#142544" />
        </Pressable>
        <Text style={s.title}>Choose service location</Text>
      </View>
      <View style={s.search}>
        <Search color="#64748B" size={19} />
        <TextInput style={s.input} placeholder="Search street, area or PIN code" placeholderTextColor="#64748B"
          value={query} onChangeText={setQuery} editable={ready && !savingUI} returnKeyType="search" />
        {query ? <Pressable hitSlop={10} accessibilityLabel="Clear search" onPress={() => setQuery('')}><X color="#475569" size={19} /></Pressable> : null}
      </View>
      <View style={s.map} pointerEvents={savingUI ? 'none' : 'auto'}>
        <MapView ref={map} style={StyleSheet.absoluteFill}
          provider={Platform.OS === 'android' ? PROVIDER_GOOGLE : undefined}
          initialRegion={initial ? region(initial) : region(city, 0.16)}
          customMapStyle={MINIMAL_LIGHT_MAP_STYLE}
          rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false}
          onMapReady={() => { setReady(true); if (initial) settle(initial); }}
          onPress={e => { Keyboard.dismiss(); setQuery(''); moveTo(e.nativeEvent.coordinate); }}
          onPanDrag={() => { touched.current = true; Keyboard.dismiss(); }}
          onRegionChangeStart={(_, details) => {
            if (saving.current) return;
            if (details?.isGesture) touched.current = true;
            invalidate();
            setStatus('Move the map to place the pin.');
          }}
          onRegionChangeComplete={settle}
        />
        <View pointerEvents="none" style={s.pin}>
          <MapPin color={blue} fill="#FFFFFF" size={44} strokeWidth={3} />
        </View>
        {ready ? <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={() => locate()} style={s.gps}>
          <LocateFixed size={21} color={blue} /><Text style={s.link}>Use my location</Text>
        </Pressable> : <ActivityIndicator color={blue} />}
        {term.length >= 2 ? (
          <ScrollView keyboardShouldPersistTaps="handled" style={s.results}>
            {searching ? <ActivityIndicator style={s.row} color={blue} /> :
              results.length ? results.map((item, i) => (
                <Pressable key={item.placeId || String(i)} style={s.row} onPress={() => locate(item)}>
                  <Text style={s.area}>{item.address.shortAddress || item.address.area}</Text>
                  <Text style={s.copy} numberOfLines={2}>{item.address.fullAddress || item.address.formattedAddress}</Text>
                </Pressable>
              )) : <Text style={s.row}>No matches. Try a nearby landmark.</Text>}
          </ScrollView>
        ) : null}
      </View>
      {!query && <View style={s.sheet}>
        <Text style={s.label}>SERVICE LOCATION</Text>
        <Text numberOfLines={1} style={s.area}>{address?.shortAddress || address?.area || 'Place the pin at your entrance'}</Text>
        {address || !error ? <Text style={s.copy} numberOfLines={2}>{address ?
          details : status}</Text> : null}
        {error ? <Text accessibilityLiveRegion="polite" style={s.error} numberOfLines={3}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={disabled}
          onPress={() => retry && point.current ? settle(point.current) : confirm()}
          style={({ pressed }) => [s.button, disabled && s.disabled, pressed && { opacity: 0.8 }]}>
          {busy || savingUI ? <ActivityIndicator color="white" /> : null}
          <Text style={s.buttonText}>{savingUI ? 'Checking availability…' : busy ? 'Locating…' : retry ? 'Retry address lookup' : 'Confirm location'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={s.manual} disabled={savingUI} onPress={() => router.setParams({ mode: 'manual' })}>
          <Text style={s.link}>Enter PIN code or choose a saved address</Text>
        </Pressable>
      </View>}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'white' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8, paddingVertical: 5 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontWeight: '700', color: '#10213E', fontSize: 19 },
  search: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 12, paddingHorizontal: 14, gap: 10, backgroundColor: '#F1F5FA', borderRadius: 15 },
  input: { flex: 1, minHeight: 48, color: '#142544', fontSize: 15 },
  map: { flex: 1, backgroundColor: '#EDF3FA', justifyContent: 'center' },
  pin: { position: 'absolute', top: '50%', left: '50%', marginLeft: -22, marginTop: -42 },
  gps: { position: 'absolute', bottom: 24, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 46, backgroundColor: '#FFF', paddingHorizontal: 16, borderRadius: 24, elevation: 4, borderColor: '#D1E1FF', borderWidth: 1 },
  results: { position: 'absolute', top: 0, left: 12, right: 12, maxHeight: '95%', backgroundColor: 'white', borderRadius: 16, elevation: 8 },
  row: { padding: 14, borderBottomColor: '#E9EEF7', borderBottomWidth: 1 },
  sheet: { paddingHorizontal: 20, paddingTop: 18, gap: 6 },
  label: { color: blue, fontSize: 11, letterSpacing: 1, fontWeight: '800' },
  area: { color: '#10213E', fontSize: 18, fontWeight: '700' },
  copy: { color: '#52627A', fontSize: 14, lineHeight: 20 },
  error: { color: '#AC341D', fontSize: 14 },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: blue, minHeight: 54, borderRadius: 16, marginTop: 8 },
  disabled: { backgroundColor: '#6881AA' },
  buttonText: { color: 'white', fontSize: 16, fontWeight: '700' },
  manual: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  link: { fontSize: 14, color: blue, fontWeight: '600', textAlign: 'center' },
});
