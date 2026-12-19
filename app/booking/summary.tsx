/**
 * Booking Summary Screen — review order, friend booking, apply coupon, select payment, and place booking.
 * Enforces transaction-time serviceability assertion against Spring Boot PostgreSQL schema,
 * strict coordinate & 6-digit pincode validation, and independent recipient address handling for friend bookings.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Switch,
} from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  bookingApi,
  cartApi,
  userApi,
  servicesApi,
  BookingRequest,
  DynamicServiceDetail,
  ServiceQuoteResponse,
  generateUUID,
} from '../../src/api/client';
import { useCart, PaymentMethod } from '../../src/context/CartContext';
import { formatReadableDuration, normalizeDurationOptions } from '../../src/services/durationPricing';
import { useUserLocation } from '../../src/hooks/useUserLocation';
import { useWallet } from '../../src/hooks/useWallet';
import { isPlaceholderCoordinate, sendBookingAddressToBackend } from '../../src/services/locationService';
import { isValidCoordinate } from '../../src/services/coordinates';
import { useAuth } from '../../src/context/AuthContext';
import { CUSTOMER_AUTH_ENABLED } from '../../src/config/features';
import { BookingProgressBar } from '../../src/components/common/BookingProgressBar';
import { Colors, Typography, Spacing, BorderRadius } from '../../src/constants/theme';
import { Users, AlertTriangle } from 'lucide-react-native';

const PAYMENT_METHODS: { id: PaymentMethod; label: string; icon: string }[] = [
  { id: 'WALLET', label: 'HomeEase Wallet', icon: '💳' },
  { id: 'UPI', label: 'UPI / GPay / PhonePe', icon: '📱' },
  { id: 'CARD', label: 'Credit / Debit Card', icon: '💳' },
  { id: 'NET_BANKING', label: 'Net Banking', icon: '🏦' },
  { id: 'COD', label: 'Cash on Delivery', icon: '💵' },
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Sub-service UUIDs are resolved dynamically from catalog / service detail responses.

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function BillRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.billRow}>
      <Text style={[styles.billLabel, highlight && styles.billLabelHighlight]}>{label}</Text>
      <Text style={[styles.billValue, highlight && styles.billValueHighlight]}>{value}</Text>
    </View>
  );
}

export default function SummaryScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated, isLoading: authLoading, user, ensureGuestSession } = useAuth();
  const guest = !isAuthenticated || Boolean(user?.phoneNumber?.startsWith('g:'));
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const {
    cart,
    setCoupon,
    setPaymentMethod,
    setAddress,
    updateQuantity,
    updateItemDuration,
    removeServiceFromCart,
    syncCatalogServiceUpdate,
    clearCart,
  } = useCart();
  const userLoc = useUserLocation();
  const { balance, deductMoney } = useWallet();

  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateUUID());
  const confirmedQuoteAmountRef = useRef<number | null>(
    cart.items[0]?.quoteConfirmed ? Number(cart.items[0]?.confirmedQuoteAmount ?? cart.items[0]?.unitPrice ?? 0) : null
  );

  const [couponCode, setCouponCode] = useState(cart.coupon?.code || '');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);

  // Friend / third-party booking state
  const [isForFriend, setIsForFriend] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientAddress, setRecipientAddress] = useState('');
  const [recipientPincode, setRecipientPincode] = useState('');

  // Live address serviceability state for the summary view
  const [checkAttempt, setCheckAttempt] = useState(0);
  const [addressServiceability, setAddressServiceability] = useState<{
    checking: boolean;
    retryable?: boolean;
    serviceable: boolean;
    pincode: string;
    message: string;
  } | null>(null);
  const [serverQuote, setServerQuote] = useState<ServiceQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteConfirmed, setQuoteConfirmed] = useState(Boolean(cart.items[0]?.quoteConfirmed));
  const [expectedPricingVersion, setExpectedPricingVersion] = useState<number | undefined>(
    cart.items[0]?.pricingVersion ?? cart.selectedService?.pricingVersion
  );
  const [serviceDetail, setServiceDetail] = useState<DynamicServiceDetail | null>(null);

  const primaryServiceId = cart.selectedService?.serviceId || cart.category?.serviceId || '';
  const primaryCartItem = cart.items[0];
  const requiresStartingFromConfirmation = Boolean(
    serverQuote?.requireConfirmedQuote ||
      cart.items.some((i) => i.requireConfirmedQuote || i.pricingType === 'STARTING_FROM') ||
      cart.selectedService?.requireConfirmedQuote ||
      cart.selectedService?.pricingType === 'STARTING_FROM'
  );

  useEffect(() => {
    if (!primaryServiceId || !UUID_REGEX.test(primaryServiceId)) {
      setServiceDetail(null);
      return;
    }
    let mounted = true;
    servicesApi
      .getServiceDetail(primaryServiceId)
      .then((detail) => {
        if (mounted) setServiceDetail(detail);
      })
      .catch(() => {
        // Summary continues safely with cart item snapshot
      });
    return () => {
      mounted = false;
    };
  }, [primaryServiceId, cart.catalogSyncSeq]);

  const summaryDurationOptions = React.useMemo(
    () => normalizeDurationOptions(serviceDetail),
    [serviceDetail]
  );

  useEffect(() => {
    const itemsToQuote = cart.items.length > 0
      ? cart.items.filter((item) => UUID_REGEX.test(item.serviceId))
      : [];

    if (itemsToQuote.length === 0 && (!primaryServiceId || !UUID_REGEX.test(primaryServiceId))) {
      setServerQuote(null);
      return;
    }

    let active = true;
    setQuoteLoading(true);
    const summaryPin = (
      isForFriend ? recipientPincode : (cart.selectedAddress?.pincode || userLoc.address?.pincode || '')
    ).replace(/\D/g, '');

    if (itemsToQuote.length <= 1) {
      const targetItem = itemsToQuote[0] || primaryCartItem;
      const targetId = targetItem?.serviceId || primaryServiceId;
      const addonInputs = (targetItem?.selectedAddons || [])
        .filter((a) => UUID_REGEX.test(a.addon.addonId))
        .map((a) => ({ addonId: a.addon.addonId, quantity: Math.max(1, Number(a.quantity) || 1) }));

      servicesApi
        .quoteService(targetId, {
          quantity: Math.max(1, Number(targetItem?.quantity) || 1),
          durationId: targetItem?.durationId,
          requestedDurationMinutes:
            targetItem?.requestedDurationMinutes || targetItem?.estimatedMinutes,
          packageId: targetItem?.packageId,
          subServiceId: targetItem?.legacySubServiceId,
          addons: addonInputs.length > 0 ? addonInputs : undefined,
          couponCode: cart.coupon?.code || undefined,
          ...(summaryPin.length === 6 ? { pincode: summaryPin } : {}),
        })
        .then((res) => {
          if (active) {
            setServerQuote(res);
            if (res?.pricingVersion) {
              setExpectedPricingVersion(res.pricingVersion);
            }
            if (
              confirmedQuoteAmountRef.current !== null &&
              Math.abs(Number(res?.baseSubtotal ?? 0) - confirmedQuoteAmountRef.current) >= 0.01
            ) {
              setQuoteConfirmed(false);
              confirmedQuoteAmountRef.current = null;
            }
          }
        })
        .catch(() => {
          if (active) setServerQuote(null);
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    } else {
      Promise.all(
        itemsToQuote.map((item) =>
          servicesApi.quoteService(item.serviceId, {
            quantity: Math.max(1, Number(item.quantity) || 1),
            durationId: item.durationId,
            requestedDurationMinutes: item.requestedDurationMinutes || item.estimatedMinutes,
            packageId: item.packageId,
            subServiceId: item.legacySubServiceId,
            addons: item.selectedAddons
              .filter((a) => UUID_REGEX.test(a.addon.addonId))
              .map((a) => ({ addonId: a.addon.addonId, quantity: Math.max(1, Number(a.quantity) || 1) })),
            ...(summaryPin.length === 6 ? { pincode: summaryPin } : {}),
          })
        )
      )
        .then((quotes) => {
          if (!active) return;
          const baseSubtotal = quotes.reduce((s, q) => s + Number(q.baseSubtotal || 0), 0);
          const addonTotal = quotes.reduce((s, q) => s + Number(q.addonTotal || 0), 0);
          const platformFee = quotes.reduce((s, q) => s + Number(q.platformFee || 0), 0);
          const taxAmount = quotes.reduce((s, q) => s + Number(q.taxAmount || 0), 0);
          const discountAmount = Math.min(baseSubtotal, Number(cart.coupon?.discountAmount || 0));
          const totalPayable = Math.max(0, baseSubtotal + addonTotal + platformFee + taxAmount - discountAmount);
          const estimatedMinutes = quotes.reduce((s, q) => s + Number(q.estimatedMinutes || 60), 0);
          const requireConfirmedQuote = quotes.some((q) => Boolean(q.requireConfirmedQuote));
          setServerQuote({
            ...quotes[0],
            baseSubtotal,
            addonTotal,
            platformFee,
            taxAmount,
            discountAmount,
            totalPayable,
            estimatedMinutes,
            requireConfirmedQuote,
          });
          if (
            confirmedQuoteAmountRef.current !== null &&
            Math.abs(baseSubtotal - confirmedQuoteAmountRef.current) >= 0.01
          ) {
            setQuoteConfirmed(false);
            confirmedQuoteAmountRef.current = null;
          }
        })
        .catch(() => {
          if (active) setServerQuote(null);
        })
        .finally(() => {
          if (active) setQuoteLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [
    primaryServiceId,
    primaryCartItem,
    cart.items,
    cart.catalogSyncSeq,
    cart.coupon?.code,
    cart.coupon?.discountAmount,
    cart.selectedAddress?.pincode,
    userLoc.address?.pincode,
    isForFriend,
    recipientPincode,
  ]);

  useEffect(() => {
    let isMounted = true;
    async function verifyCurrentAddressService() {
      const rawPin = isForFriend
        ? recipientPincode
        : cart.selectedAddress?.pincode || userLoc.address?.pincode || '';
      const pin = rawPin.replace(/\D/g, '');

      if (pin.length !== 6) {
        if (isMounted) {
          setAddressServiceability({
            checking: false,
            serviceable: false,
            pincode: pin,
            message: 'Location Not Serviceable: A 6-digit PIN code is required to check serviceability.',
          });
        }
        return;
      }

      if (isMounted) {
        setAddressServiceability({
          checking: true,
          serviceable: false,
          pincode: pin,
          message: 'Checking service availability...',
        });
      }

      try {
        const res = await bookingApi.checkServiceability(pin);
        if (isMounted) {
          setAddressServiceability({
            checking: false,
            serviceable: res.serviceable,
            pincode: pin,
            message: res.serviceable
              ? res.message || 'Great! HomeEase services are available in your area.'
              : res.message || 'Location Not Serviceable: HomeEase is not available in this PIN code.',
          });
        }
      } catch {
        if (isMounted) {
          setAddressServiceability({
            checking: false,
            serviceable: false,
            pincode: pin,
            retryable: true,
            message: 'Could not verify availability. Check your connection and retry.',
          });
        }
      }
    }

    verifyCurrentAddressService();

    return () => {
      isMounted = false;
    };
  }, [cart.selectedAddress, userLoc.address, isForFriend, recipientPincode, checkAttempt]);

  // Auto-fetch and select user's active selected address or saved address if not already selected
  useEffect(() => {
    if (!cart.selectedAddress) {
      // 1. If user has an active selected address in LocationContext, prioritize it as the active booking address
      if (userLoc.address && userLoc.location && userLoc.address.pincode && /^\d{6}$/.test(userLoc.address.pincode)) {
        setAddress({
          id: (userLoc.address as any).id || `loc-${userLoc.address.pincode}`,
          userId: '',
          title: userLoc.address.shortAddress || userLoc.address.area || 'Selected Address',
          addressLine: userLoc.address.addressLine || userLoc.address.area || 'Selected Address',
          city: userLoc.address.city || 'Hyderabad',
          state: userLoc.address.state || 'Telangana',
          pincode: userLoc.address.pincode,
          lat: userLoc.location.latitude,
          lng: userLoc.location.longitude,
          isDefault: false,
        });
        return;
      }

      // 2. Otherwise load saved addresses from user profile
      userApi
        .getAddresses()
        .then((addresses) => {
          if (addresses && addresses.length > 0) {
            const defaultAddr = addresses.find((a) => a.isDefault) || addresses[0];
            setAddress(defaultAddr);
          } else if (userLoc.address && userLoc.location) {
            setAddress({
              id: 'current-location',
              userId: '',
              title: userLoc.address.shortAddress || 'Current Location',
              addressLine: userLoc.address.addressLine || userLoc.address.area || 'Current Location',
              city: userLoc.address.city || 'Hyderabad',
              state: userLoc.address.state || 'Telangana',
              pincode: userLoc.address.pincode,
              lat: userLoc.location.latitude,
              lng: userLoc.location.longitude,
              isDefault: true,
            });
          }
        })
        .catch(() => {
          if (userLoc.address && userLoc.location) {
            setAddress({
              id: 'current-location',
              userId: '',
              title: userLoc.address.shortAddress || 'Current Location',
              addressLine: userLoc.address.addressLine || userLoc.address.area || 'Current Location',
              city: userLoc.address.city || 'Hyderabad',
              state: userLoc.address.state || 'Telangana',
              pincode: userLoc.address.pincode,
              lat: userLoc.location.latitude,
              lng: userLoc.location.longitude,
              isDefault: true,
            });
          }
        });
    }
  }, [cart.selectedAddress, setAddress, userLoc.address, userLoc.location]);

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    setCouponError('');
    try {
      const result = await bookingApi.validateCoupon(couponCode.trim().toUpperCase(), cart.subtotal);
      if (result.valid) {
        setCoupon(result);
      } else {
        setCouponError(result.message || 'Invalid coupon');
      }
    } catch (e: any) {
      setCouponError(e?.message || 'Failed to validate coupon');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setCoupon(null);
    setCouponCode('');
    setCouponError('');
  };

  const handlePlaceBooking = async () => {
    if (bookingLoading || isSubmittingRef.current) return;

    if (authLoading) return;
    if (guest && !isForFriend && (!guestName.trim() || !/^[6-9][0-9]{9}$/.test(guestPhone))) {
      Alert.alert('Contact details required', 'Enter your name and 10-digit mobile number.');
      return;
    }
    if (guest && cart.paymentMethod && cart.paymentMethod !== 'COD') {
      Alert.alert('Choose cash on delivery', 'Guest booking supports cash on delivery.');
      setPaymentMethod('COD');
      return;
    }

    if (cart.items.length === 0 && !cart.selectedService?.serviceId && !cart.category?.serviceId) {
      Alert.alert('No Service Selected', 'Please select a service before booking.');
      return;
    }

    const selectedServiceId = (cart.selectedService?.serviceId || cart.category?.serviceId || '').trim();
    if (!selectedServiceId) {
      Alert.alert('Error', 'Selected service is missing.');
      return;
    }

    let targetPincode = '';
    let targetAddressLine = '';
    let targetCity = '';
    let userLat = Number.NaN;
    let userLng = Number.NaN;

    if (isForFriend) {
      // 1. Validate friend fields
      if (!recipientName.trim()) {
        Alert.alert('Recipient Name Required', 'Please enter the name of the person receiving the service.');
        return;
      }

      const cleanedPhone = recipientPhone.trim().replace(/[\s-]/g, '');
      const phoneRegex = /^(?:\+91|0)?[6-9]\d{9}$/;
      if (!phoneRegex.test(cleanedPhone)) {
        Alert.alert(
          'Invalid Mobile Number',
          'Please enter a valid 10-digit Indian mobile number for the recipient.'
        );
        return;
      }

      if (!recipientAddress.trim() || recipientAddress.trim().length < 5) {
        Alert.alert(
          'Recipient Address Required',
          'Please enter the complete doorstep address (flat, building, street, area) for the recipient.'
        );
        return;
      }

      const cleanedPin = recipientPincode.trim().replace(/\D/g, '');
      if (cleanedPin.length !== 6) {
        Alert.alert(
          'Location Not Serviceable',
          'Please enter a valid 6-digit PIN code for the recipient address.'
        );
        return;
      }

      targetPincode = cleanedPin;
      targetAddressLine = recipientAddress.trim();
      targetCity = cart.selectedAddress?.city || userLoc.address?.city || 'City';
      const fallbackFriendLat = cart.selectedAddress?.lat ?? userLoc.location?.latitude;
      const fallbackFriendLng = cart.selectedAddress?.lng ?? userLoc.location?.longitude;
      if (typeof fallbackFriendLat === 'number' && typeof fallbackFriendLng === 'number' && isValidCoordinate(fallbackFriendLat, fallbackFriendLng)) {
        userLat = fallbackFriendLat;
        userLng = fallbackFriendLng;
      }
    } else {
      // Self booking: address is required
      let address = cart.selectedAddress;
      if (!address) {
        if (userLoc.address && userLoc.location && userLoc.address.pincode && /^\d{6}$/.test(userLoc.address.pincode)) {
          address = {
            id: (userLoc.address as any).id || `loc-${userLoc.address.pincode}`,
            userId: '',
            title: userLoc.address.shortAddress || userLoc.address.area || 'Selected Address',
            addressLine: userLoc.address.addressLine || userLoc.address.area || 'Selected Address',
            city: userLoc.address.city || 'Hyderabad',
            state: userLoc.address.state || 'Telangana',
            pincode: userLoc.address.pincode,
            lat: userLoc.location.latitude,
            lng: userLoc.location.longitude,
            isDefault: false,
          };
          setAddress(address);
        } else {
          try {
            const addresses = await userApi.getAddresses();
            if (addresses && addresses.length > 0) {
              address = addresses.find((a) => a.isDefault) || addresses[0];
              setAddress(address);
            }
          } catch { }
        }
      }

      if (!address || !isValidCoordinate(address.lat, address.lng) || isPlaceholderCoordinate(address.lat, address.lng)) {
        Alert.alert(
          'Choose your service address',
          'Search for your street or building, or use your current location. A PIN code alone is not enough: HomeEase cannot send a worker to a general area point.',
          [{ text: 'Choose location', onPress: () => router.push('/location/select') }],
        );
        return;
      }

      // Check coordinates validity
      if (isValidCoordinate(address.lat, address.lng)) {
        userLat = address.lat;
        userLng = address.lng;
      }

      targetAddressLine = address.addressLine || 'Service Location';
      targetCity = address.city || 'Hyderabad';

      // Resolve 6-digit pincode strictly from selected address as source of truth
      let rawPin = address.pincode || (userLoc.address?.pincode && /^\d{6}$/.test(userLoc.address.pincode) ? userLoc.address.pincode : '');
      if (!rawPin) {
        const match = `${address.city || ''} ${address.addressLine || ''}`.match(/\b\d{6}\b/);
        if (match) rawPin = match[0];
      }
      const cleanedPin = rawPin.replace(/\D/g, '');
      if (cleanedPin.length !== 6) {
        Alert.alert(
          'Location Not Serviceable',
          'Your selected delivery address does not have a verified 6-digit PIN code. Please select a valid address.'
        );
        return;
      }
      targetPincode = cleanedPin;

      // Never replace a customer's saved doorstep coordinates with a pincode centroid.
    }

    const firstSelectedItem = cart.items[0];
    const needsQuoteConfirm = requiresStartingFromConfirmation;
    if (needsQuoteConfirm && !quoteConfirmed) {
      Alert.alert(
        'Confirm Quote Required',
        'For Starting From services, please check the quote confirmation box in Bill Summary before placing your booking.'
      );
      return;
    }

    isSubmittingRef.current = true;
    setBookingLoading(true);
    try {
      // Pre-flight backend serviceability check (Authoritative check against PostgreSQL)
      try {
        const serviceCheck = await bookingApi.checkServiceability(targetPincode);
        if (!serviceCheck.serviceable) {
          Alert.alert(
            'Location Not Serviceable',
            serviceCheck.message ||
              `HomeEase is not currently active in PIN code ${targetPincode}. Bookings outside supported areas are not permitted.`
          );
          return;
        }
      } catch (checkErr: any) {
        console.warn('[BookingSummary] Serviceability pre-check error:', checkErr);
        Alert.alert(
          'Availability not verified',
          `Could not reach HomeEase for PIN ${targetPincode}. Please retry. No booking was placed.`
        );
        return;
      }

      const scheduledDate = cart.selectedDate || new Date().toISOString().split('T')[0];
      let scheduledAt = new Date().toISOString();
      if (cart.bookingType === 'SCHEDULED') {
        scheduledAt = `${scheduledDate}T09:00:00+05:30`;
        if (cart.selectedSlot?.time) {
          const startPart = cart.selectedSlot.time.split('-')[0].trim();
          const match = startPart.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
          if (match) {
            let hrs = parseInt(match[1], 10);
            const mins = match[2];
            const mod = match[3]?.toUpperCase();
            if (mod === 'PM' && hrs < 12) hrs += 12;
            if (mod === 'AM' && hrs === 12) hrs = 0;
            scheduledAt = `${scheduledDate}T${String(hrs).padStart(2, '0')}:${mins}:00+05:30`;
          }
        }
      }

      const serviceId = (cart.selectedService?.serviceId || cart.category?.serviceId || '').trim();
      if (!UUID_REGEX.test(serviceId)) {
        Alert.alert('Invalid Service', 'Selected service is invalid. Please go back and reselect a service.');
        return;
      }

      const explicitSubServices = cart.items
        .filter((i) => i?.legacySubServiceId && UUID_REGEX.test(i.legacySubServiceId))
        .map((i) => ({
          subServiceId: i.legacySubServiceId as string,
          quantity: Math.max(1, Number(i.quantity) || 1),
        }));

      const addons = cart.items.flatMap((i) =>
        i.selectedAddons
          .filter((a) => UUID_REGEX.test(a.addon.addonId))
          .map((a) => ({
            addonId: a.addon.addonId,
            quantity: Math.max(1, Number(a.quantity) || 1),
          }))
      );

      if (!isValidCoordinate(userLat, userLng)) {
        Alert.alert('Confirm location', 'Choose the exact service address on the map before booking.', [
          { text: 'Choose location', onPress: () => router.push('/location/select') },
        ]);
        return;
      }
      const numericLat = userLat;
      const numericLng = userLng;

      const singleItemConfirmedUnitQuote = Number(
        (
          serverQuote?.confirmedQuoteAmount ??
          serverQuote?.unitPrice ??
          firstSelectedItem?.confirmedQuoteAmount ??
          firstSelectedItem?.unitPrice ??
          cart.subtotal
        ).toFixed(2)
      );
      const cartConfirmedSubtotalQuote = Number((serverQuote?.baseSubtotal ?? cart.subtotal).toFixed(2));
      const authoritativeTotalPayable = Number((serverQuote?.totalPayable ?? cart.total).toFixed(2));

      const payload: BookingRequest = {
        serviceId,
        quantity: Math.max(1, Number(firstSelectedItem?.quantity) || 1),
        ...(firstSelectedItem?.durationId && UUID_REGEX.test(firstSelectedItem.durationId)
          ? { durationId: firstSelectedItem.durationId }
          : {}),
        ...(firstSelectedItem?.packageId && UUID_REGEX.test(firstSelectedItem.packageId)
          ? { packageId: firstSelectedItem.packageId }
          : {}),
        ...(explicitSubServices.length > 0 ? { subServices: explicitSubServices } : {}),
        addons: addons.length > 0 ? addons : undefined,
        ...(cart.coupon && { couponCode: cart.coupon.code }),
        scheduledAt,
        userLat: numericLat,
        userLng: numericLng,
        userLocation: isForFriend
          ? `${targetAddressLine}, ${targetCity} (${targetPincode})`
          : `${targetAddressLine}, ${targetCity}`,
        paymentMethod: cart.paymentMethod || 'COD',
        pincode: targetPincode,
        addressId: !guest && !isForFriend && cart.selectedAddress?.id ? cart.selectedAddress.id : undefined,
        isForFriend: Boolean(isForFriend),
        idempotencyKey: idempotencyKeyRef.current,
        requestedDurationMinutes:
          firstSelectedItem?.requestedDurationMinutes || firstSelectedItem?.estimatedMinutes,
        expectedPricingVersion: serverQuote?.pricingVersion ?? expectedPricingVersion,
        ...(needsQuoteConfirm
          ? {
              quoteConfirmed: true,
              confirmedQuoteAmount: singleItemConfirmedUnitQuote,
            }
          : {}),
        ...(guest &&
          !isForFriend && {
            recipientName: guestName.trim(),
            recipientPhone: guestPhone,
            recipientAddress: targetAddressLine,
          }),
        ...(isForFriend && {
          recipientName: recipientName.trim(),
          recipientPhone: recipientPhone.trim().replace(/[\s-]/g, ''),
          recipientAddress: `${targetAddressLine}, ${targetCity} (${targetPincode})`,
        }),
      };

      // Pre-confirmation revalidation: price, duration, worker availability, and slot availability
      try {
        const validation = await bookingApi.validateBeforeBooking({
          serviceId,
          bookingType: cart.bookingType,
          durationId:
            firstSelectedItem?.durationId && UUID_REGEX.test(firstSelectedItem.durationId)
              ? firstSelectedItem.durationId
              : undefined,
          requestedDurationMinutes:
            firstSelectedItem?.requestedDurationMinutes || firstSelectedItem?.estimatedMinutes,
          packageId:
            firstSelectedItem?.packageId && UUID_REGEX.test(firstSelectedItem.packageId)
              ? firstSelectedItem.packageId
              : undefined,
          subServiceId: firstSelectedItem?.legacySubServiceId,
          quantity: Math.max(1, Number(firstSelectedItem?.quantity) || 1),
          addons: addons.length > 0 ? addons : undefined,
          couponCode: cart.coupon?.code || undefined,
          pincode: targetPincode,
          userLat: numericLat,
          userLng: numericLng,
          scheduledDate: cart.bookingType === 'SCHEDULED' ? scheduledDate : undefined,
          timeSlot:
            cart.bookingType === 'SCHEDULED'
              ? (cart.selectedSlot?.time || '09:00 AM - 10:00 AM')
              : undefined,
          expectedPricingVersion: serverQuote?.pricingVersion ?? expectedPricingVersion,
          ...(needsQuoteConfirm
            ? {
                quoteConfirmed: true,
                confirmedQuoteAmount: singleItemConfirmedUnitQuote,
              }
            : {}),
        });

        if (validation) {
          if (validation.priceChanged && validation.quote) {
            setServerQuote(validation.quote);
            if (validation.quote.pricingVersion) {
              setExpectedPricingVersion(validation.quote.pricingVersion);
            }
            setQuoteConfirmed(false);
            confirmedQuoteAmountRef.current = null;
            idempotencyKeyRef.current = generateUUID();
            Alert.alert(
              'Price Updated',
              validation.message ||
                `Service pricing updated to ₹${Math.round(validation.quote.totalPayable).toLocaleString('en-IN')}. Please review your summary and tap Place Booking again.`
            );
            return;
          }
          if (!validation.valid) {
            Alert.alert(
              validation.slotAvailable === false
                ? 'Slot Unavailable'
                : validation.workerAvailable === false
                  ? 'Partners Busy'
                  : 'Booking Validation Notice',
              validation.message || 'Please review your selected duration or time slot before confirming.'
            );
            return;
          }
        }
      } catch (valErr: any) {
        if (valErr?.status === 404 || valErr?.status === 501) {
          // Graceful fallback when running against an older backend node
        } else if (valErr?.status === 400 || valErr?.status === 409) {
          Alert.alert('Cannot Confirm Booking', valErr?.message || 'Booking validation failed.');
          return;
        }
      }

      if (cart.paymentMethod === 'WALLET') {
        if (balance < authoritativeTotalPayable) {
          Alert.alert(
            'Insufficient Wallet Balance',
            `Your wallet balance is ₹${balance.toLocaleString('en-IN')}, but total payable is ₹${authoritativeTotalPayable.toLocaleString('en-IN')}. Please top up your wallet or select another payment method.`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Top Up Wallet', onPress: () => router.push('/profile/wallet') },
            ]
          );
          return;
        }
      }

      if (CUSTOMER_AUTH_ENABLED) await ensureGuestSession();
      if (!guest && !isForFriend && cart.selectedAddress) {
        sendBookingAddressToBackend({
          label: cart.selectedAddress.title || 'Delivery Address',
          addressLine: targetAddressLine,
          city: targetCity,
          pincode: targetPincode,
          latitude: userLat,
          longitude: userLng,
        }).catch((err) => {
          console.warn('[BookingSummary] Backend address storage warning:', err);
        });
      }

      let booking: any;
      if (cart.items.length > 1) {
        if (guest) {
          Alert.alert(
            'Multiple Services Selected',
            'Please sign in to check out multiple different services together, or remove extra items below to place a single-service guest booking.'
          );
          return;
        }
        await cartApi.clearCart().catch(() => null);
        const servicePricingVersions: Record<string, number> = {};
        for (const item of cart.items) {
          if (item.serviceId && item.pricingVersion != null) {
            servicePricingVersions[item.serviceId] = Number(item.pricingVersion);
          }
          await cartApi.addToCart({
            serviceId: item.serviceId,
            durationId: item.durationId,
            packageId: item.packageId,
            subServiceId: item.legacySubServiceId,
            quantity: Math.max(1, Number(item.quantity) || 1),
            requestedDurationMinutes: item.requestedDurationMinutes || item.estimatedMinutes,
          });
        }
        const slotText = cart.selectedSlot?.time || '09:00 AM - 10:00 AM';
        booking = await cartApi.checkout({
          bookingType: cart.bookingType,
          userLat: numericLat,
          userLng: numericLng,
          address: isForFriend
            ? `${targetAddressLine}, ${targetCity} (${targetPincode})`
            : `${targetAddressLine}, ${targetCity}`,
          pincode: targetPincode,
          paymentMethod: cart.paymentMethod || 'COD',
          ...(cart.bookingType === 'SCHEDULED' ? { scheduledDate, timeSlot: slotText } : {}),
          ...(cart.coupon ? { couponCode: cart.coupon.code } : {}),
          expectedPricingVersion: serverQuote?.pricingVersion ?? expectedPricingVersion,
          servicePricingVersions: Object.keys(servicePricingVersions).length > 0 ? servicePricingVersions : undefined,
          requestedDurationMinutes:
            firstSelectedItem?.requestedDurationMinutes || firstSelectedItem?.estimatedMinutes,
          ...(needsQuoteConfirm
            ? {
                quoteConfirmed: true,
                confirmedQuoteAmount: cartConfirmedSubtotalQuote,
              }
            : {}),
          ...(isForFriend
            ? {
                isForFriend: true,
                recipientName: recipientName.trim(),
                recipientPhone: recipientPhone.trim().replace(/[\s-]/g, ''),
              }
            : {}),
          idempotencyKey: idempotencyKeyRef.current,
        });
      } else if (cart.bookingType === 'INSTANT') {
        booking = await bookingApi.createInstantBooking({
          ...payload,
          bookingType: 'INSTANT',
        });
      } else {
        const slotText = cart.selectedSlot?.time || '09:00 AM - 10:00 AM';
        booking = await bookingApi.createScheduledBooking({
          ...payload,
          bookingType: 'SCHEDULED',
          scheduledDate,
          timeSlot: slotText,
          holdId: cart.activeHold?.holdId,
          lockToken: cart.activeHold?.lockToken,
        });
      }

      // Deduct authoritative total payable (including GST) from wallet if paid via WALLET
      if (cart.paymentMethod === 'WALLET') {
        try {
          await deductMoney(
            authoritativeTotalPayable,
            `Booking #${booking.bookingId.slice(-6).toUpperCase()}`
          );
        } catch (walletErr) {
          console.warn('[BookingSummary] Wallet deduction warning:', walletErr);
        }
      }

      // Ensure bookingId exists before clearing cart and moving to success screen
      if (booking?.bookingId) {
        clearCart();
        router.replace({
          pathname: '/booking/success',
          params: {
            bookingId: booking.bookingId,
            scheduledAt: booking.scheduledAt,
            serviceName:
              booking.serviceName ||
              cart.selectedService?.name ||
              cart.category?.name ||
              'Home Service',
          },
        });
      } else {
        throw new Error('Booking could not be confirmed. Please check your bookings.');
      }
    } catch (e: any) {
      if (e?.status === 401 || e?.status === 403) {
        Alert.alert('Booking session unavailable', 'Your cart is saved. Please try again.');
        return;
      }
      const isPricingMismatch =
        e?.status === 409 ||
        e?.code === 'PRICING_VERSION_MISMATCH' ||
        /pricing version mismatch|price has changed|stale pricing/i.test(e?.message || '');
      if (isPricingMismatch) {
        try {
          const fallbackServiceId = (cart.selectedService?.serviceId || cart.category?.serviceId || '').trim();
          const quoteItems =
            cart.items.length > 0
              ? cart.items.filter((it) => UUID_REGEX.test(it.serviceId))
              : [];
          if (quoteItems.length > 1) {
            const quotes = await Promise.all(
              quoteItems.map((it) =>
                servicesApi.quoteService(it.serviceId, {
                  quantity: Math.max(1, Number(it.quantity) || 1),
                  durationId: it.durationId,
                  requestedDurationMinutes: it.requestedDurationMinutes || it.estimatedMinutes,
                  packageId: it.packageId,
                  subServiceId: it.legacySubServiceId,
                  addons: it.selectedAddons
                    .filter((a) => UUID_REGEX.test(a.addon.addonId))
                    .map((a) => ({ addonId: a.addon.addonId, quantity: Math.max(1, Number(a.quantity) || 1) })),
                  pincode: targetPincode,
                })
              )
            );
            quotes.forEach((q) => {
              if (q?.serviceId) {
                syncCatalogServiceUpdate({
                  serviceId: q.serviceId,
                  pricingVersion: q.pricingVersion,
                  basePrice: q.unitPrice,
                  minDurationMinutes: q.estimatedMinutes,
                  gstPercentage: q.gstPercentage,
                  requireConfirmedQuote: q.requireConfirmedQuote,
                  pricingType: q.pricingType,
                });
              }
            });
            const baseSubtotal = quotes.reduce((s, q) => s + Number(q.baseSubtotal || 0), 0);
            const addonTotal = quotes.reduce((s, q) => s + Number(q.addonTotal || 0), 0);
            const platformFee = quotes.reduce((s, q) => s + Number(q.platformFee || 0), 0);
            const taxAmount = quotes.reduce((s, q) => s + Number(q.taxAmount || 0), 0);
            const discountAmount = Math.min(baseSubtotal, Number(cart.coupon?.discountAmount || 0));
            const totalPayable = Math.max(0, baseSubtotal + addonTotal + platformFee + taxAmount - discountAmount);
            const estimatedMinutes = quotes.reduce((s, q) => s + Number(q.estimatedMinutes || 60), 0);
            const requireConfirmedQuote = quotes.some((q) => Boolean(q.requireConfirmedQuote));
            setServerQuote({
              ...quotes[0],
              baseSubtotal,
              addonTotal,
              platformFee,
              taxAmount,
              discountAmount,
              totalPayable,
              estimatedMinutes,
              requireConfirmedQuote,
            });
            setQuoteConfirmed(false);
            confirmedQuoteAmountRef.current = null;
            idempotencyKeyRef.current = generateUUID();
            Alert.alert(
              'Price Updated',
              `Cart pricing updated to ₹${Math.round(totalPayable).toLocaleString('en-IN')}. Review your Bill Summary and tap Place Booking to confirm.`
            );
          } else {
            const activeAddons = cart.items.flatMap((i) =>
              i.selectedAddons
                .filter((a) => UUID_REGEX.test(a.addon.addonId))
                .map((a) => ({
                  addonId: a.addon.addonId,
                  quantity: Math.max(1, Number(a.quantity) || 1),
                }))
            );
            const freshQuote = await servicesApi.quoteService(fallbackServiceId, {
              quantity: Math.max(1, Number(firstSelectedItem?.quantity) || 1),
              durationId: firstSelectedItem?.durationId,
              requestedDurationMinutes:
                firstSelectedItem?.requestedDurationMinutes || firstSelectedItem?.estimatedMinutes,
              packageId: firstSelectedItem?.packageId,
              subServiceId: firstSelectedItem?.legacySubServiceId,
              addons: activeAddons.length > 0 ? activeAddons : undefined,
              couponCode: cart.coupon?.code || undefined,
              pincode: targetPincode,
            });
            setServerQuote(freshQuote);
            if (freshQuote?.pricingVersion) {
              setExpectedPricingVersion(freshQuote.pricingVersion);
              syncCatalogServiceUpdate({
                serviceId: fallbackServiceId,
                pricingVersion: freshQuote.pricingVersion,
                basePrice: freshQuote.unitPrice,
                minDurationMinutes: freshQuote.estimatedMinutes,
                gstPercentage: freshQuote.gstPercentage,
                requireConfirmedQuote: freshQuote.requireConfirmedQuote,
                pricingType: freshQuote.pricingType,
              });
            }
            setQuoteConfirmed(false);
            confirmedQuoteAmountRef.current = null;
            idempotencyKeyRef.current = generateUUID();
            Alert.alert(
              'Price Updated',
              `Service pricing updated to ₹${Math.round(freshQuote.totalPayable).toLocaleString('en-IN')} (v${freshQuote.pricingVersion || 'latest'}). Review your Bill Summary and tap Place Booking to confirm.`
            );
          }
        } catch {
          idempotencyKeyRef.current = generateUUID();
          Alert.alert(
            'Price Changed During Checkout',
            e?.message || 'Service pricing changed recently. Please review and reconfirm.'
          );
        }
        return;
      }
      console.error('[BookingSummary] Booking submission error:', e);
      const isTimeout =
        e?.status === 408 ||
        (typeof e?.message === 'string' &&
          (e.message.toLowerCase().includes('longer than expected') ||
            e.message.toLowerCase().includes('timeout') ||
            e.message.toLowerCase().includes('aborted') ||
            e.message.toLowerCase().includes('canceled')));

      if (isTimeout) {
        Alert.alert(
          'Booking Processing',
          'Your booking request was submitted to the network and may still be dispatching a worker. Please check "My Bookings" before placing another request to avoid duplicates.',
          [
            {
              text: 'View My Bookings',
              onPress: () => router.push('/bookings' as any),
            },
            {
              text: 'Stay Here',
              style: 'cancel',
            },
          ]
        );
      } else {
        // A new key only when the server definitely rejected the request. After a network drop or server error the
        // booking may already exist, so the retry must reuse the key or it creates a duplicate booking.
        const status = Number(e?.status);
        if (status >= 400 && status < 500 && status !== 409) {
          idempotencyKeyRef.current = generateUUID();
        }
        Alert.alert('Booking Failed', e?.message || 'Something went wrong while placing your booking.');
      }
    } finally {
      isSubmittingRef.current = false;
      setBookingLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      {/* Header with Safe Status Area */}
      <View style={[styles.headerContainer, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </Pressable>
          <Text style={styles.headerTitle}>Booking Confirmation</Text>
          <View style={{ width: 40 }} />
        </View>
        <BookingProgressBar currentStep={cart.selectedAddress || isForFriend ? 4 : 3} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: 110 + Math.max(insets.bottom, 12) }}
        showsVerticalScrollIndicator={false}
      >
        {/* Services */}
        <SectionCard title={cart.items.length > 1 ? `Selected Services (${cart.items.length})` : 'Selected Service'}>
          {cart.items.length > 0 ? (
            <>
              {cart.items.map((item) => (
                <View key={`${item.serviceId}-${item.legacySubServiceId || 'default'}`} style={styles.serviceRow}>
                  <View style={styles.serviceRowLeft}>
                    <Text style={styles.serviceRowName}>
                      {item.serviceName}
                      {item.quantity > 1 ? ` × ${item.quantity}` : ''}
                    </Text>
                    {item.durationLabel || item.requestedDurationMinutes || item.packageName ? (
                      <Text style={styles.serviceRowAddons}>
                        {[
                          item.packageName,
                          item.durationLabel ||
                            (item.requestedDurationMinutes
                              ? formatReadableDuration(item.requestedDurationMinutes)
                              : undefined),
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </Text>
                    ) : null}
                    {item.selectedAddons.length > 0 && (
                      <Text style={styles.serviceRowAddons}>
                        +{item.selectedAddons.map((a) => a.addon.name).join(', ')}
                      </Text>
                    )}
                    <View style={styles.cartQtyRow}>
                      <Pressable
                        style={styles.cartQtyBtn}
                        onPress={() =>
                          item.quantity > 1
                            ? updateQuantity(item.serviceId, item.quantity - 1)
                            : removeServiceFromCart(item.serviceId)
                        }
                      >
                        <Text style={styles.cartQtyBtnText}>−</Text>
                      </Pressable>
                      <Text style={styles.cartQtyValue}>{item.quantity}</Text>
                      <Pressable
                        style={styles.cartQtyBtn}
                        onPress={() => updateQuantity(item.serviceId, item.quantity + 1)}
                      >
                        <Text style={styles.cartQtyBtnText}>+</Text>
                      </Pressable>
                      {cart.items.length > 1 && (
                        <Pressable
                          style={styles.cartRemoveBtn}
                          onPress={() => removeServiceFromCart(item.serviceId)}
                        >
                          <Text style={styles.cartRemoveText}>Remove</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                  <Text style={styles.serviceRowPrice}>
                    ₹{(
                      item.unitPrice * item.quantity +
                      item.selectedAddons.reduce((s, a) => s + a.addon.price * a.quantity, 0)
                    ).toLocaleString('en-IN')}
                  </Text>
                </View>
              ))}
              <Pressable
                style={styles.addMoreServicesLink}
                onPress={() => router.push('/(tabs)/categories')}
              >
                <Text style={styles.addMoreServicesText}>+ Add another service</Text>
              </Pressable>
              {cart.items.length === 1 && summaryDurationOptions.length > 1 ? (
                <View style={styles.durationAdjustBox}>
                  <Text style={styles.durationAdjustTitle}>Adjust Service Duration</Text>
                  <View style={styles.durationAdjustGrid}>
                    {summaryDurationOptions.map((opt) => {
                      const activeDurId = primaryCartItem?.durationId;
                      const activeMins =
                        primaryCartItem?.requestedDurationMinutes || primaryCartItem?.estimatedMinutes;
                      const isSel = activeDurId && !opt.synthetic
                        ? activeDurId === opt.durationId
                        : activeMins === opt.minutes;
                      return (
                        <Pressable
                          key={opt.durationId}
                          style={[styles.durationAdjustCard, isSel && styles.durationAdjustCardActive]}
                          onPress={() => {
                            if (primaryCartItem) {
                              updateItemDuration({
                                serviceId: primaryCartItem.serviceId,
                                durationId: opt.synthetic ? undefined : opt.durationId,
                                durationLabel: opt.label,
                                requestedDurationMinutes: opt.minutes,
                                unitPrice: opt.price,
                              });
                            }
                          }}
                        >
                          <Text
                            style={[
                              styles.durationAdjustLabel,
                              isSel && styles.durationAdjustLabelActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={[
                              styles.durationAdjustPrice,
                              isSel && styles.durationAdjustPriceActive,
                            ]}
                          >
                            ₹{Math.round(opt.price).toLocaleString('en-IN')}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </>
          ) : cart.selectedService ? (
            <View style={styles.serviceRow}>
              <View style={styles.serviceRowLeft}>
                <Text style={styles.serviceRowName}>{cart.selectedService.name}</Text>
              </View>
              <Text style={styles.serviceRowPrice}>
                ₹{Number(cart.selectedService.basePrice ?? cart.selectedService.startingPrice ?? 0).toLocaleString('en-IN')}
              </Text>
            </View>
          ) : null}
        </SectionCard>

        {/* Appointment Mode */}
        <SectionCard title={cart.bookingType === 'INSTANT' ? "⚡ Instant Booking" : "📅 Scheduled Appointment"}>
          {cart.bookingType === 'INSTANT' ? (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Dispatch Type</Text>
                <Text style={[styles.infoValue, { color: '#059669', fontWeight: '700' }]}>⚡ Immediate Dispatch</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Estimated Arrival</Text>
                <Text style={[styles.infoValue, { color: '#059669', fontWeight: '800' }]}>~{cart.estimatedArrivalMinutes || 18} Minutes</Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Scheduled Date</Text>
                <Text style={styles.infoValue}>{cart.selectedDate || '—'}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Time Window</Text>
                <Text style={styles.infoValue}>{cart.selectedSlot?.time || '—'}</Text>
              </View>
            </>
          )}
        </SectionCard>

        {/* Friend / Third-Party Booking Card: guests give one contact name, number and address below */}
        {!guest && (
        <View style={styles.friendCard}>
          <View style={styles.friendHeader}>
            <View style={styles.friendTitleRow}>
              <Users size={18} color={Colors.primary} />
              <Text style={styles.friendTitle}>Booking for someone else?</Text>
            </View>
            <Switch
              value={isForFriend}
              onValueChange={setIsForFriend}
              trackColor={{ false: '#E5E7EB', true: Colors.primaryFade }}
              thumbColor={isForFriend ? Colors.primary : '#9CA3AF'}
            />
          </View>
          <Text style={styles.friendSub}>
            Send service professionals directly to a friend or family member's address in Hyderabad.
          </Text>

          {isForFriend && (
            <View style={styles.friendForm}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Recipient Full Name *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. Rahul Sharma"
                  placeholderTextColor={Colors.textMuted}
                  value={recipientName}
                  onChangeText={setRecipientName}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Recipient Mobile Number *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="10-digit mobile number"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={recipientPhone}
                  onChangeText={setRecipientPhone}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Recipient Doorstep Address *</Text>
                <TextInput
                  style={[styles.textInput, { height: 60, textAlignVertical: 'top' }]}
                  placeholder="Flat/House no., Building, Street, Locality"
                  placeholderTextColor={Colors.textMuted}
                  multiline
                  value={recipientAddress}
                  onChangeText={setRecipientAddress}
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Recipient Delivery Pincode (6 digits) *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g. 500072"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={6}
                  value={recipientPincode}
                  onChangeText={setRecipientPincode}
                />
                {isForFriend && addressServiceability && recipientPincode.replace(/\D/g, '').length === 6 && (
                  addressServiceability.checking ? (
                    <Text style={{ fontSize: 11, color: Colors.textMuted, marginTop: 4 }}>
                      Checking service availability...
                    </Text>
                  ) : addressServiceability.serviceable ? (
                    <Text style={{ fontSize: 11, color: '#059669', fontFamily: Typography.fontFamily.semiBold, marginTop: 4 }}>
                      ✓ Serviceable Area — Doorstep available in PIN {addressServiceability.pincode}
                    </Text>
                  ) : (
                    <View style={styles.unserviceableWarningBox}>
                      <AlertTriangle size={14} color="#DC2626" />
                      <Text style={styles.unserviceableWarningText}>
                        {addressServiceability.message}
                      </Text>
                    </View>
                  )
                )}
              </View>
            </View>
          )}
        </View>
        )}

        {guest && !isForFriend && (
          <SectionCard title="Contact details">
            <TextInput style={{ borderWidth: 1, borderColor: Colors.border, padding: 12, borderRadius: 8, marginBottom: 8 }} placeholder="Your name" value={guestName} onChangeText={setGuestName} maxLength={100} />
            <TextInput style={{ borderWidth: 1, borderColor: Colors.border, padding: 12, borderRadius: 8 }} placeholder="10-digit mobile number" keyboardType="phone-pad" value={guestPhone} onChangeText={v => setGuestPhone(v.replace(/\D/g, '').slice(0, 10))} maxLength={10} />
          </SectionCard>
        )}

        {/* Address (Self Booking) */}
        {!isForFriend && (
          <SectionCard title="📍 Service Location">
            {cart.selectedAddress ? (
              <View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flex: 1, marginRight: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Text style={styles.addressTitle}>{cart.selectedAddress.title || 'Home'}</Text>
                      {cart.selectedAddress.lat ? (
                        <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                          <Text style={{ fontFamily: Typography.fontFamily.medium, fontSize: 10, color: Colors.primary }}>
                            GPS Verified
                          </Text>
                        </View>
                      ) : null}
                      {cart.selectedAddress.pincode ? (
                        <View style={{ backgroundColor: addressServiceability?.serviceable ? '#ECFDF5' : '#FEF2F2', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 }}>
                          <Text style={{ fontFamily: Typography.fontFamily.bold, fontSize: 10, color: addressServiceability?.serviceable ? '#059669' : '#DC2626' }}>
                            PIN: {cart.selectedAddress.pincode}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.addressLine}>{cart.selectedAddress.addressLine}</Text>
                    <Text style={styles.addressCity}>{cart.selectedAddress.city}</Text>
                  </View>
                  <Pressable
                    onPress={() => router.push('/location/select')}
                    accessibilityRole="button"
                    accessibilityLabel="Change address"
                    style={{ paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#EFF6FF', borderRadius: 8 }}
                  >
                    <Text style={{ color: Colors.primary, fontFamily: Typography.fontFamily.bold, fontSize: 13 }}>
                      Change
                    </Text>
                  </Pressable>
                </View>

                {/* Serviceability Banner for Self Address */}
                {addressServiceability && !addressServiceability.serviceable && !addressServiceability.checking && (
                  <View style={styles.unserviceableWarningBox}>
                    <AlertTriangle size={15} color="#DC2626" />
                    <Text style={styles.unserviceableWarningText}>
                      {addressServiceability.message || 'Bookings outside supported areas are not permitted.'}
                    </Text>
                  </View>
                )}
              </View>
            ) : (
              <Pressable
                style={styles.addAddressBtn}
                onPress={() => router.push('/location/select')}
              >
                <Text style={styles.addAddressText}>+ Select or Add Delivery Address</Text>
              </Pressable>
            )}
          </SectionCard>
        )}

        {/* Coupon */}
        <SectionCard title="🏷️ Promo Code">
          {cart.coupon ? (
            <View style={styles.couponApplied}>
              <View style={styles.couponAppliedLeft}>
                <Text style={styles.couponAppliedIcon}>🎉</Text>
                <View>
                  <Text style={styles.couponAppliedCode}>{cart.coupon.code}</Text>
                  <Text style={styles.couponAppliedSaving}>
                    You save ₹{cart.coupon.discountAmount}
                  </Text>
                </View>
              </View>
              <Pressable onPress={handleRemoveCoupon}>
                <Text style={styles.removeCouponText}>Remove</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.couponRow}>
              <TextInput
                style={styles.couponInput}
                value={couponCode}
                onChangeText={(t) => { setCouponCode(t.toUpperCase()); setCouponError(''); }}
                placeholder="Enter promo code"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="characters"
                returnKeyType="done"
                onSubmitEditing={handleApplyCoupon}
              />
              <TouchableOpacity
                style={styles.couponBtn}
                onPress={handleApplyCoupon}
                disabled={couponLoading || !couponCode.trim()}
              >
                {couponLoading ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <LinearGradient colors={[Colors.primary, Colors.primaryDark]} style={styles.couponBtnGradient}>
                    <Text style={styles.couponBtnText}>Apply</Text>
                  </LinearGradient>
                )}
              </TouchableOpacity>
            </View>
          )}
          {couponError ? <Text style={styles.couponError}>{couponError}</Text> : null}
        </SectionCard>

        {/* Payment Method */}
        <SectionCard title="💳 Payment Method">
          {PAYMENT_METHODS.filter(method => !guest || method.id === 'COD').map((method) => {
            const isWallet = method.id === 'WALLET';
            const isSelected = cart.paymentMethod === method.id;
            return (
              <Pressable
                key={method.id}
                style={[
                  styles.paymentOption,
                  isSelected && styles.paymentOptionSelected,
                ]}
                onPress={() => setPaymentMethod(method.id)}
              >
                <Text style={styles.paymentIcon}>{method.icon}</Text>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.paymentLabel, isSelected && styles.paymentLabelSelected]}>
                    {method.label}
                  </Text>
                  {isWallet && (
                    <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 6, paddingVertical: 1.5, borderRadius: 6 }}>
                      <Text style={{ fontFamily: Typography.fontFamily.semiBold, fontSize: 10, color: '#059669' }}>
                        ₹{balance.toLocaleString('en-IN')}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={[styles.radio, isSelected && styles.radioSelected]}>
                  {isSelected && <View style={styles.radioDot} />}
                </View>
              </Pressable>
            );
          })}
        </SectionCard>

        {/* Bill breakdown (authoritative server quote when available) */}
        <SectionCard title="Bill Summary">
          {quoteLoading ? (
            <View style={{ paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator size="small" color={Colors.primary} />
              <Text style={{ fontSize: 12.5, color: Colors.textMuted }}>Updating authoritative quote...</Text>
            </View>
          ) : null}
          <BillRow
            label="Duration"
            value={formatReadableDuration(
              serverQuote?.estimatedMinutes ||
                primaryCartItem?.requestedDurationMinutes ||
                primaryCartItem?.estimatedMinutes ||
                60
            )}
          />
          <BillRow
            label="Service Subtotal"
            value={`₹${Math.round(serverQuote?.baseSubtotal ?? cart.subtotal).toLocaleString('en-IN')}`}
          />
          {(serverQuote?.addonTotal ?? 0) > 0 && (
            <BillRow
              label="Add-ons"
              value={`₹${Math.round(serverQuote!.addonTotal).toLocaleString('en-IN')}`}
            />
          )}
          {(serverQuote?.platformFee ?? 0) > 0 && (
            <BillRow
              label="Platform Fee"
              value={`₹${Math.round(serverQuote!.platformFee).toLocaleString('en-IN')}`}
            />
          )}
          {(serverQuote?.taxAmount ?? 0) > 0 && (
            <BillRow
              label={serverQuote?.gstPercentage ? `GST (${serverQuote.gstPercentage}%)` : 'Taxes & GST'}
              value={`₹${Math.round(serverQuote!.taxAmount).toLocaleString('en-IN')}`}
            />
          )}
          {(serverQuote?.discountAmount ?? cart.discount) > 0 && (
            <BillRow
              label="Discount"
              value={`-₹${Math.round(serverQuote?.discountAmount ?? cart.discount).toLocaleString('en-IN')}`}
            />
          )}
          <View style={styles.divider} />
          <BillRow
            label="Total Payable"
            value={`₹${Math.round(serverQuote?.totalPayable ?? cart.total).toLocaleString('en-IN')}`}
            highlight
          />
          {requiresStartingFromConfirmation && (
            <Pressable
              onPress={() => {
                setQuoteConfirmed((prev) => {
                  const next = !prev;
                  confirmedQuoteAmountRef.current = next
                    ? Number(serverQuote?.baseSubtotal ?? cart.subtotal)
                    : null;
                  return next;
                });
              }}
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: quoteConfirmed ? '#155EEF' : '#F59E0B',
                backgroundColor: quoteConfirmed ? '#EFF6FF' : '#FFFBEB',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 5,
                  borderWidth: 1.5,
                  borderColor: quoteConfirmed ? '#155EEF' : '#D97706',
                  backgroundColor: quoteConfirmed ? '#155EEF' : '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {quoteConfirmed ? <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>✓</Text> : null}
              </View>
              <Text style={{ flex: 1, fontSize: 12, color: '#1E293B', lineHeight: 17 }}>
                I confirm the Starting From base quote of ₹
                {Math.round(serverQuote?.baseSubtotal ?? cart.subtotal).toLocaleString('en-IN')}
                {Math.round(serverQuote?.taxAmount ?? 0) > 0
                  ? ` (total incl. GST ₹${Math.round(serverQuote?.totalPayable ?? cart.total).toLocaleString('en-IN')})`
                  : ''}{' '}
                (final scope confirmed before work begins).
              </Text>
            </Pressable>
          )}
        </SectionCard>
      </ScrollView>

      {/* Place booking CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
        <View style={styles.footerTotal}>
          <Text style={styles.footerTotalLabel}>Total Payable</Text>
          <Text style={styles.footerTotalValue}>
            ₹{Math.round(serverQuote?.totalPayable ?? cart.total).toLocaleString('en-IN')}
          </Text>
        </View>
        <TouchableOpacity
          style={[
            styles.placeBtn,
            addressServiceability && !addressServiceability.retryable && !addressServiceability.serviceable && styles.placeBtnDisabled,
          ]}
          onPress={addressServiceability?.retryable ? () => setCheckAttempt(n => n + 1) : handlePlaceBooking}
          disabled={bookingLoading || !!addressServiceability?.checking}
          activeOpacity={0.85}
        >
          <LinearGradient
            colors={
              addressServiceability && !addressServiceability.retryable && !addressServiceability.serviceable
                ? ['#9CA3AF', '#6B7280']
                : [Colors.primary, Colors.primaryDark]
            }
            style={styles.placeBtnGradient}
          >
            {bookingLoading ? (
              <View style={styles.loadingBtnRow}>
                <ActivityIndicator color="#fff" size="small" />
                <Text style={[styles.placeBtnText, { marginLeft: 8 }]}>Confirming Booking...</Text>
              </View>
            ) : (
              <Text style={styles.placeBtnText}>
                {addressServiceability?.checking ? 'Checking availability…'
                  : addressServiceability?.retryable ? 'Retry availability check'
                  : addressServiceability && !addressServiceability.serviceable
                  ? 'Location Not Serviceable'
                  : 'Place Booking'}
              </Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  unserviceableWarningBox: {
    marginTop: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: 8,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unserviceableWarningText: {
    flex: 1,
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 12,
    color: '#991B1B',
    lineHeight: 16,
  },
  placeBtnDisabled: {
    opacity: 0.85,
  },
  container: { flex: 1, backgroundColor: Colors.background },
  headerContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backIcon: { color: Colors.textPrimary, fontSize: 20 },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.md,
    color: Colors.textPrimary,
  },
  scroll: { flex: 1 },
  card: {
    margin: Spacing.base,
    marginBottom: 0,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.lg,
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  cardTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  serviceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  serviceRowLeft: { flex: 1 },
  serviceRowName: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  serviceRowAddons: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  serviceRowPrice: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.primary,
  },
  cartQtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  cartQtyBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartQtyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  cartQtyValue: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
    minWidth: 16,
    textAlign: 'center',
  },
  cartRemoveBtn: {
    marginLeft: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#FEE2E2',
  },
  cartRemoveText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B91C1C',
  },
  addMoreServicesLink: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    alignItems: 'center',
  },
  addMoreServicesText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#155EEF',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  infoValue: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  friendCard: {
    margin: Spacing.base,
    marginBottom: 0,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: BorderRadius.lg,
    padding: Spacing.base,
  },
  friendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  friendTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  friendTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  friendSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
    lineHeight: 16,
  },
  friendForm: {
    marginTop: 12,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 12,
  },
  inputGroup: {
    gap: 4,
  },
  inputLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 12,
    color: '#334155',
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: Typography.fontFamily.medium,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  addressTitle: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
  },
  addressLine: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  addressCity: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textMuted,
  },
  addAddressBtn: {
    alignItems: 'center',
    padding: Spacing.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    borderRadius: BorderRadius.md,
  },
  addAddressText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primary,
  },
  couponRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  couponInput: {
    flex: 1,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    height: 44,
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textPrimary,
    letterSpacing: 2,
  },
  couponBtn: { borderRadius: BorderRadius.md, overflow: 'hidden' },
  couponBtnGradient: {
    paddingHorizontal: Spacing.md,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
  },
  couponBtnText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
    color: '#fff',
  },
  couponApplied: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.successLight,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  couponAppliedLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  couponAppliedIcon: { fontSize: 20 },
  couponAppliedCode: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: Colors.success,
  },
  couponAppliedSaving: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.success,
  },
  removeCouponText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.error,
  },
  couponError: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.error,
  },
  paymentOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  paymentOptionSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryFade,
  },
  paymentIcon: { fontSize: 20 },
  paymentLabel: {
    flex: 1,
    fontFamily: Typography.fontFamily.medium,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  paymentLabelSelected: { color: Colors.textPrimary },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: Colors.primary },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.primary,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  billLabelHighlight: {
    fontFamily: Typography.fontFamily.bold,
    color: Colors.textPrimary,
    fontSize: Typography.fontSize.base,
  },
  billValue: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.textPrimary,
  },
  billValueHighlight: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.lg,
    color: Colors.primary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.divider,
    marginVertical: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    padding: Spacing.base,
  },
  footerTotal: { gap: 2 },
  footerTotalLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.xs,
    color: Colors.textSecondary,
  },
  footerTotalValue: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.textPrimary,
  },
  placeBtn: { borderRadius: BorderRadius.lg, overflow: 'hidden' },
  placeBtnGradient: {
    paddingHorizontal: Spacing.xl,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeBtnText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: '#fff',
  },
  loadingBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationAdjustBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  durationAdjustTitle: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 12.5,
    color: '#1E3A8A',
  },
  durationAdjustGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  durationAdjustCard: {
    borderWidth: 1.5,
    borderColor: '#DBEAFE',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 112,
    gap: 2,
  },
  durationAdjustCardActive: {
    borderColor: Colors.primary,
    backgroundColor: '#EFF6FF',
  },
  durationAdjustLabel: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  durationAdjustLabelActive: {
    color: '#1E3A8A',
  },
  durationAdjustPrice: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 13,
    color: Colors.primary,
  },
  durationAdjustPriceActive: {
    color: '#1D4ED8',
  },
});
