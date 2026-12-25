/**
 * Service Details Screen (Services-Only Architecture)
 * Displays canonical BookableService details, optional durations/packages/addons,
 * authoritative server pricing quote, and proceeds directly to Date & Time selection.
 * Route: /service/[id]
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Addon,
  ServiceDurationItem,
  ServicePackageItem,
  ServiceQuoteResponse,
  SubService,
  servicesApi,
} from '../../src/api/client';
import { useCart } from '../../src/context/CartContext';
import {
  computeIntervalPriceForMinutes,
  formatReadableDuration,
  pickDefaultDurationOption,
} from '../../src/services/durationPricing';
import { useServiceDetail } from '../../src/hooks/useServiceDetail';
import { BookingProgressBar } from '../../src/components/common/BookingProgressBar';
import { useLanguage } from '../../src/i18n';
import {
  DEFAULT_SERVICE_IMAGE_ASPECT_RATIO,
  getServiceBannerHeight,
  getServiceImageUris,
  getServiceScope,
  serviceImageAspectRatio,
  type ScopeTask,
} from '../../src/services/servicePresentation';

const PRIMARY_BLUE = '#155EEF';
const WISHLIST_STORAGE_KEY = '@homeease/wishlist_ids';

function ServiceHeroImage({
  uris,
  title,
  screenWidth,
}: {
  uris: string[];
  title: string;
  screenWidth: number;
}) {
  const urisKey = uris.join('|');
  const [imageState, setImageState] = useState<{
    key: string;
    index: number;
    aspectRatio: number;
  }>({
    key: urisKey,
    index: 0,
    aspectRatio: DEFAULT_SERVICE_IMAGE_ASPECT_RATIO,
  });

  const activeIndex = imageState.key === urisKey ? imageState.index : 0;
  const activeAspectRatio =
    imageState.key === urisKey ? imageState.aspectRatio : DEFAULT_SERVICE_IMAGE_ASPECT_RATIO;
  const uri = uris[activeIndex];
  const bannerHeight = getServiceBannerHeight(screenWidth, activeAspectRatio);

  return (
    <View
      testID="service-hero-banner"
      style={[styles.heroWrap, { width: screenWidth, height: bannerHeight }]}
    >
      {uri ? (
        <Image
          key={uri}
          testID="service-hero-image"
          source={{ uri }}
          style={styles.heroImage}
          contentFit="contain"
          contentPosition="center"
          transition={180}
          accessible
          accessibilityLabel={title}
          onLoad={({ source }) => {
            const nextRatio = serviceImageAspectRatio(source?.width, source?.height);
            setImageState((prev) => {
              const prevIndex = prev.key === urisKey ? prev.index : 0;
              if (prev.key === urisKey && Math.abs(prev.aspectRatio - nextRatio) < 0.01) {
                return prev;
              }
              return { key: urisKey, index: prevIndex, aspectRatio: nextRatio };
            });
          }}
          onError={() => {
            setImageState((prev) => {
              const prevIndex = prev.key === urisKey ? prev.index : 0;
              return {
                key: urisKey,
                index: prevIndex + 1,
                aspectRatio: DEFAULT_SERVICE_IMAGE_ASPECT_RATIO,
              };
            });
          }}
        />
      ) : (
        <View style={styles.heroPlaceholder} testID="service-hero-placeholder">
          <Ionicons name="image-outline" size={48} color={PRIMARY_BLUE} />
        </View>
      )}
    </View>
  );
}

function ServiceScopeCard({
  testID,
  title,
  hint,
  tasks,
  included,
  emptyLabel,
}: {
  testID: string;
  title: string;
  hint?: string;
  tasks: ScopeTask[];
  included: boolean;
  emptyLabel: string;
}) {
  return (
    <View style={[styles.sectionCard, !included && styles.excludedSectionCard]} testID={testID}>
      <View style={styles.scopeHeaderRow}>
        <View style={[styles.scopeIconBadge, included ? styles.includedIconBadge : styles.excludedIconBadge]}>
          <Ionicons
            name={included ? 'checkmark' : 'close'}
            size={14}
            color={included ? '#15803D' : '#DC2626'}
          />
        </View>
        <Text style={styles.scopeHeading}>{title}</Text>
      </View>
      {hint ? <Text style={styles.scopeHint}>{hint}</Text> : null}
      {tasks.length > 0 ? (
        <View style={styles.scopeList}>
          {tasks.map((task, idx) => (
            <View key={`${idx}-${task.title}`} style={styles.featureRow}>
              <Ionicons
                name={included ? 'checkmark-circle' : 'close-circle-outline'}
                size={19}
                color={included ? '#16A34A' : '#DC2626'}
                style={styles.scopeRowIcon}
              />
              <View style={styles.scopeRowTextWrap}>
                <Text style={included ? styles.featureTitle : styles.excludedFeatureTitle}>
                  {task.title}
                </Text>
                {task.description ? (
                  <Text style={styles.stepDesc}>{task.description}</Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.notSpecifiedText}>{emptyLabel}</Text>
      )}
    </View>
  );
}

export default function ServiceDetailsScreen() {
  const { id, name, image } = useLocalSearchParams<{
    id: string;
    name?: string;
    image?: string;
  }>();

  const serviceId = String(id || '').trim();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { t } = useLanguage();
  const {
    selectServiceForBooking,
    addServiceToCart,
    removeServiceFromCart,
    updateItemDuration,
    isServiceSelected,
  } = useCart();
  const inCart = Boolean(serviceId && isServiceSelected(serviceId));

  const {
    data: serviceDetail,
    isLoading,
    isError,
    refetch,
  } = useServiceDetail(serviceId || undefined);

  const [isSaved, setIsSaved] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [selectedDuration, setSelectedDuration] = useState<ServiceDurationItem | null>(null);
  const [selectedPackage, setSelectedPackage] = useState<ServicePackageItem | null>(null);
  const [selectedLegacySub, setSelectedLegacySub] = useState<SubService | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<Addon[]>([]);
  const [selectedIntervalMinutes, setSelectedIntervalMinutes] = useState<number | null>(null);
  const [quote, setQuote] = useState<ServiceQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  // Sync saved wishlist flag
  useEffect(() => {
    if (!serviceId) return;
    AsyncStorage.getItem(WISHLIST_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setIsSaved(parsed.includes(serviceId));
        }
      })
      .catch(() => {});
  }, [serviceId]);

  const toggleWishlist = async () => {
    if (!serviceId) return;
    try {
      const raw = await AsyncStorage.getItem(WISHLIST_STORAGE_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      const exists = list.includes(serviceId);
      const next = exists ? list.filter((sid) => sid !== serviceId) : [...list, serviceId];
      await AsyncStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(next));
      setIsSaved(!exists);
    } catch {
      setIsSaved((prev) => !prev);
    }
  };

  // Active durations, packages, legacy sub-services & addons
  const durations = useMemo(
    () =>
      ((serviceDetail?.durationOptions && serviceDetail.durationOptions.length > 0
        ? serviceDetail.durationOptions
        : serviceDetail?.durations) ?? [])
        .filter((d) => d && d.active !== false && Number(d.minutes) > 0)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.minutes - b.minutes),
    [serviceDetail]
  );

  const intervalDurationOptions = useMemo(() => {
    if (!serviceDetail || durations.length > 0) return [];
    const minDur = Number(serviceDetail.minDurationMinutes ?? serviceDetail.defaultDurationMinutes ?? serviceDetail.estimatedMinutes);
    const maxDur = Number(serviceDetail.maxDurationMinutes || minDur);
    const step = Number(serviceDetail.durationIntervalMinutes ?? serviceDetail.additionalIntervalMinutes);
    if (
      !(minDur > 0) || !Number.isFinite(step) || step <= 0 ||
      !(maxDur > minDur) ||
      (serviceDetail.pricingType !== 'HOURLY' &&
        serviceDetail.pricingType !== 'BASE_PLUS_ADDITIONAL' &&
        !serviceDetail.additionalIntervalPrice)
    ) {
      return [];
    }
    const opts: number[] = [];
    for (let m = minDur; m <= maxDur && opts.length < 16; m += step) {
      opts.push(m);
    }
    return opts.length > 1 ? opts : [];
  }, [serviceDetail, durations.length]);

  const packages = useMemo(
    () =>
      (serviceDetail?.packages ?? [])
        .filter((p) => p && p.active !== false)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)),
    [serviceDetail?.packages]
  );

  const legacySubServices = useMemo(() => {
    const raw = (serviceDetail?.subServices ?? []).filter(
      (s) => s && s.subServiceId && s.isActive !== false
    );
    // Show legacy sub-service selector only when multiple distinct variants remain in a service
    return raw.length > 1 ? raw : [];
  }, [serviceDetail?.subServices]);

  const availableAddons = useMemo(() => {
    const map = new Map<string, Addon>();
    for (const a of serviceDetail?.addons ?? []) {
      if (a && a.addonId && a.isActive !== false) map.set(a.addonId, a);
    }
    if (selectedLegacySub) {
      for (const a of selectedLegacySub.addons ?? []) {
        if (a && a.addonId && a.isActive !== false && !map.has(a.addonId)) {
          map.set(a.addonId, a);
        }
      }
    } else if (serviceDetail?.subServices?.length === 1) {
      for (const a of serviceDetail.subServices[0].addons ?? []) {
        if (a && a.addonId && a.isActive !== false && !map.has(a.addonId)) {
          map.set(a.addonId, a);
        }
      }
    }
    return Array.from(map.values());
  }, [serviceDetail, selectedLegacySub]);

  // Select default options when loaded and keep in sync when admin updates prices/durations
  useEffect(() => {
    if (!serviceDetail) return;
    if (durations.length > 0) {
      const currentMatch = selectedDuration
        ? durations.find((d) => d.durationId === selectedDuration.durationId)
        : null;
      if (!currentMatch) {
        const picked = pickDefaultDurationOption(
          durations.map((d) => ({
            ...d,
            label: formatReadableDuration(d.minutes),
            active: d.active !== false,
            displayOrder: d.displayOrder ?? 0,
          })),
          serviceDetail
        );
        const target = (picked && durations.find((d) => d.durationId === picked.durationId)) || durations[0];
        setSelectedDuration(target);
      } else if (
        currentMatch.price !== selectedDuration?.price ||
        currentMatch.minutes !== selectedDuration?.minutes ||
        currentMatch.label !== selectedDuration?.label
      ) {
        setSelectedDuration(currentMatch);
      }
    } else if (selectedDuration) {
      setSelectedDuration(null);
    }
    if (intervalDurationOptions.length > 0) {
      const preferred =
        serviceDetail.defaultDurationMinutes &&
        intervalDurationOptions.includes(serviceDetail.defaultDurationMinutes)
          ? serviceDetail.defaultDurationMinutes
          : intervalDurationOptions[0];
      if (selectedIntervalMinutes === null || !intervalDurationOptions.includes(selectedIntervalMinutes)) {
        setSelectedIntervalMinutes(preferred);
      }
    }
    if (packages.length > 0 && !selectedPackage) {
      setSelectedPackage(null); // Packages remain opt-in unless chosen
    }
    if (legacySubServices.length > 1 && !selectedLegacySub) {
      setSelectedLegacySub(legacySubServices[0]);
    }
  }, [
    serviceDetail,
    durations,
    intervalDurationOptions,
    packages.length,
    legacySubServices,
    selectedDuration,
    selectedIntervalMinutes,
    selectedPackage,
    selectedLegacySub,
  ]);

  // Fetch authoritative quote from backend whenever pricing configuration changes
  useEffect(() => {
    if (!serviceId || !serviceDetail || serviceDetail.isActive === false) return;
    let active = true;
    setQuoteLoading(true);
    servicesApi
      .quoteService(serviceId, {
        quantity,
        durationId: selectedDuration?.durationId,
        requestedDurationMinutes: selectedDuration?.minutes ?? selectedIntervalMinutes ?? undefined,
        packageId: selectedPackage?.packageId,
        subServiceId: selectedLegacySub?.subServiceId,
        addons: selectedAddons.map((a) => ({ addonId: a.addonId, quantity: 1 })),
      })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch(() => {
        if (active) setQuote(null);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    serviceId,
    serviceDetail,
    quantity,
    selectedDuration?.durationId,
    selectedDuration?.minutes,
    selectedIntervalMinutes,
    selectedPackage?.packageId,
    selectedLegacySub?.subServiceId,
    selectedAddons,
  ]);

  const serviceTitle =
    serviceDetail?.serviceName || serviceDetail?.name || (name as string) || t('serviceDetails');
  const serviceSubtitle =
    serviceDetail?.shortDescription?.trim() || serviceDetail?.subtitle?.trim() || '';
  const description = serviceDetail?.description?.trim() || '';
  const distinctSubtitle =
    serviceSubtitle && serviceSubtitle.toLowerCase() !== description.toLowerCase()
      ? serviceSubtitle
      : '';

  const heroImageUris = useMemo(
    () => getServiceImageUris(serviceDetail, typeof image === 'string' ? image : undefined),
    [serviceDetail, image]
  );
  const serviceScope = useMemo(() => getServiceScope(serviceDetail), [serviceDetail]);

  const intervalComputedPrice = useMemo(() => {
    if (durations.length > 0 || !selectedIntervalMinutes || !serviceDetail) return null;
    return computeIntervalPriceForMinutes(selectedIntervalMinutes, serviceDetail);
  }, [durations.length, selectedIntervalMinutes, serviceDetail]);

  const baseUnitPrice = Number(
    selectedPackage?.price ??
      selectedDuration?.price ??
      intervalComputedPrice ??
      selectedLegacySub?.basePrice ??
      serviceDetail?.basePrice ??
      serviceDetail?.startingPrice ??
      0
  );
  const addonsSum = selectedAddons.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
  const estimatedMinutes = Number(
    selectedPackage?.durationMins ??
      selectedDuration?.minutes ??
      selectedIntervalMinutes ??
      selectedLegacySub?.estimatedMins ??
      quote?.estimatedMinutes ??
      serviceDetail?.minDurationMinutes ??
      serviceDetail?.defaultDurationMinutes ??
      serviceDetail?.estimatedMinutes
  );
  const displayTotalPayable = Number(
    quote?.totalPayable ?? baseUnitPrice * quantity + addonsSum
  );

  const hasDuration = Number.isFinite(estimatedMinutes) && estimatedMinutes > 0;
  const isServiceUnavailable = !hasDuration || serviceDetail?.isActive === false || serviceDetail?.status === 'DRAFT' || serviceDetail?.status === 'ARCHIVED';
  const bookingTypes =
    Array.isArray(serviceDetail?.bookingTypes) && serviceDetail.bookingTypes.length > 0
      ? serviceDetail.bookingTypes.map((bt) => String(bt).toUpperCase())
      : [
          ...(serviceDetail?.instantBookingEnabled !== false ? ['INSTANT'] : []),
          ...(serviceDetail?.scheduledBookingEnabled !== false ? ['SCHEDULED'] : []),
        ];
  const supportsInstant = serviceDetail?.instantBookingEnabled !== false && bookingTypes.includes('INSTANT');

  const toggleAddon = (addon: Addon) => {
    setSelectedAddons((prev) =>
      prev.some((a) => a.addonId === addon.addonId)
        ? prev.filter((a) => a.addonId !== addon.addonId)
        : [...prev, addon]
    );
  };

  const handleShare = async () => {
    try {
      await Share.share({
        message: `${serviceTitle} — ₹${Math.round(baseUnitPrice)} on HomeEase`,
      });
    } catch {
      // ignore
    }
  };

  const handleSelectDurationCard = (dur: ServiceDurationItem) => {
    setSelectedDuration(dur);
    if (serviceDetail && inCart) {
      updateItemDuration({
        serviceId: serviceDetail.serviceId,
        durationId: dur.durationId,
        durationLabel: formatReadableDuration(dur.minutes),
        requestedDurationMinutes: dur.minutes,
        unitPrice: Number(dur.price),
      });
    }
  };

  const handleSelectIntervalMinutes = (mins: number, priceVal: number) => {
    setSelectedIntervalMinutes(mins);
    if (serviceDetail && inCart) {
      updateItemDuration({
        serviceId: serviceDetail.serviceId,
        durationId: undefined,
        durationLabel: formatReadableDuration(mins),
        requestedDurationMinutes: mins,
        unitPrice: priceVal,
      });
    }
  };

  const handleToggleAddToCart = () => {
    if (!serviceDetail || isServiceUnavailable) return;
    if (inCart) {
      removeServiceFromCart(serviceDetail.serviceId);
      return;
    }
    addServiceToCart(serviceDetail, {
      quantity,
      unitPrice: baseUnitPrice,
      estimatedMinutes,
      requestedDurationMinutes: selectedDuration?.minutes ?? selectedIntervalMinutes ?? estimatedMinutes,
      pricingVersion: quote?.pricingVersion ?? serviceDetail.pricingVersion ?? 1,
      requireConfirmedQuote: Boolean(quote?.requireConfirmedQuote ?? serviceDetail.requireConfirmedQuote ?? serviceDetail.pricingType === 'STARTING_FROM'),
      durationId: selectedDuration?.durationId,
      durationLabel: selectedDuration
        ? formatReadableDuration(selectedDuration.minutes)
        : selectedIntervalMinutes
          ? formatReadableDuration(selectedIntervalMinutes)
          : undefined,
      packageId: selectedPackage?.packageId,
      packageName: selectedPackage?.name,
      subService: selectedLegacySub || undefined,
      addons: selectedAddons,
      bookingType: supportsInstant ? 'INSTANT' : 'SCHEDULED',
    });
  };

  const handleBookNow = () => {
    if (!serviceDetail || isServiceUnavailable) return;

    selectServiceForBooking(serviceDetail, {
      quantity,
      unitPrice: baseUnitPrice,
      estimatedMinutes,
      requestedDurationMinutes: selectedDuration?.minutes ?? selectedIntervalMinutes ?? estimatedMinutes,
      pricingVersion: quote?.pricingVersion ?? serviceDetail.pricingVersion ?? 1,
      requireConfirmedQuote: Boolean(quote?.requireConfirmedQuote ?? serviceDetail.requireConfirmedQuote ?? serviceDetail.pricingType === 'STARTING_FROM'),
      durationId: selectedDuration?.durationId,
      durationLabel: selectedDuration
        ? formatReadableDuration(selectedDuration.minutes)
        : selectedIntervalMinutes
          ? formatReadableDuration(selectedIntervalMinutes)
          : undefined,
      packageId: selectedPackage?.packageId,
      packageName: selectedPackage?.name,
      subService: selectedLegacySub || undefined,
      addons: selectedAddons,
      bookingType: supportsInstant ? 'INSTANT' : 'SCHEDULED',
    });

    router.push({
      pathname: '/booking/date-time',
      params: {
        serviceId: serviceDetail.serviceId,
        bookingType: supportsInstant ? 'INSTANT' : 'SCHEDULED',
      },
    });
  };

  if (isLoading && !serviceDetail) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={PRIMARY_BLUE} />
        <Text style={styles.loadingText}>{t('loadingServices')}</Text>
      </View>
    );
  }

  if (isError && !serviceDetail) {
    return (
      <View style={styles.loadingScreen}>
        <StatusBar style="dark" />
        <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
        <Text style={styles.loadingText}>{t('noServicesFound')}</Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Pressable style={styles.secondaryBtn} onPress={() => router.back()}>
            <Text style={styles.secondaryBtnText}>← Back</Text>
          </Pressable>
          <Pressable style={styles.primaryBtn} onPress={() => refetch()}>
            <Text style={styles.primaryBtnText}>{t('retry')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={[styles.topSafeFill, { height: insets.top, backgroundColor: PRIMARY_BLUE }]} />

      {/* Sticky Progress Header */}
      <View style={[styles.topHeader, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.headerNavRow}>
          <Pressable
            style={styles.iconCircle}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerNavTitle} numberOfLines={1}>
            {t('serviceDetails')}
          </Text>
          <View style={styles.headerRight}>
            <Pressable style={styles.iconCircle} onPress={handleShare} accessibilityLabel="Share">
              <Ionicons name="share-outline" size={18} color="#FFFFFF" />
            </Pressable>
            <Pressable style={styles.iconCircle} onPress={toggleWishlist} accessibilityLabel="Wishlist">
              <Ionicons
                name={isSaved ? 'heart' : 'heart-outline'}
                size={18}
                color={isSaved ? '#FCA5A5' : '#FFFFFF'}
              />
            </Pressable>
          </View>
        </View>
        <BookingProgressBar currentStep={1} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 + Math.max(insets.bottom, 16) }}
      >
        {/* Full-Width Uncropped Service Banner */}
        <ServiceHeroImage
          uris={heroImageUris}
          title={serviceTitle}
          screenWidth={screenWidth}
        />

        {/* Inactive warning banner */}
        {isServiceUnavailable ? (
          <View style={styles.unavailableBanner}>
            <Ionicons name="warning-outline" size={18} color="#B91C1C" />
            <Text style={styles.unavailableText}>{t('currentlyUnavailable')}</Text>
          </View>
        ) : null}

        {/* Service Name, Price & Duration, Description */}
        <View style={styles.sectionCard}>
          <Text style={styles.serviceTitle}>{serviceTitle}</Text>

          {/* Rating, Price & Duration */}
          <View style={styles.statsRow}>
            <Text style={styles.priceValue}>
              {serviceDetail?.pricingType === 'STARTING_FROM' ? `${t('startingFrom')} ` : ''}₹
              {Math.round(baseUnitPrice).toLocaleString('en-IN')}
              {serviceDetail?.pricingType === 'HOURLY' ? ` ${t('perHour')}` : ''}
            </Text>

            <View style={styles.metaBadges}>
              {hasDuration ? <View style={styles.metaPill}>
                <Ionicons name="time-outline" size={14} color={PRIMARY_BLUE} />
                <Text style={styles.metaPillText}>
                  {formatReadableDuration(estimatedMinutes)}
                </Text>
              </View> : null}
              {typeof serviceDetail?.rating === 'number' && serviceDetail.rating > 0 ? (
                <View style={styles.metaPill}>
                  <Ionicons name="star" size={14} color="#F59E0B" />
                  <Text style={styles.metaPillText}>
                    {serviceDetail.rating.toFixed(1)}
                    {serviceDetail.totalReviews > 0 ? ` (${serviceDetail.totalReviews})` : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Description immediately below the price */}
          {distinctSubtitle ? <Text style={styles.serviceSubtitle}>{distinctSubtitle}</Text> : null}
          {description ? <Text style={styles.description}>{description}</Text> : null}

          {/* Quantity selector */}
          <View style={styles.quantityRow}>
            <Text style={styles.quantityLabel}>{t('quantity')}</Text>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepperBtn}
                onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                accessibilityRole="button"
                accessibilityLabel="Decrease quantity"
              >
                <Ionicons name="remove" size={16} color={PRIMARY_BLUE} />
              </Pressable>
              <Text style={styles.stepperVal}>{quantity}</Text>
              <Pressable
                style={styles.stepperBtn}
                onPress={() => setQuantity((q) => Math.min(10, q + 1))}
                accessibilityRole="button"
                accessibilityLabel="Increase quantity"
              >
                <Ionicons name="add" size={16} color={PRIMARY_BLUE} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Select Service Duration — Configured duration options */}
        {durations.length > 0 ? (
          <View style={styles.sectionCard}>
            <View style={styles.durationSectionHeader}>
              <Text style={styles.sectionTitle}>{t('selectServiceDuration')}</Text>
              <Text style={styles.durationSectionHint}>Live configured pricing</Text>
            </View>
            <View style={styles.durationCardsGrid}>
              {durations.map((dur) => {
                const selected = selectedDuration?.durationId === dur.durationId;
                const readable = formatReadableDuration(dur.minutes);
                const hasMrp = dur.originalPrice != null && Number(dur.originalPrice) > Number(dur.price);
                return (
                  <Pressable
                    key={dur.durationId}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.durationCard, selected && styles.durationCardSelected]}
                    onPress={() => handleSelectDurationCard(dur)}
                  >
                    <View style={styles.durationCardTopRow}>
                      <Text style={[styles.durationCardLabel, selected && styles.durationCardLabelSelected]}>
                        {readable}
                      </Text>
                      {selected ? (
                        <View style={styles.durationCheckCircle}>
                          <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                        </View>
                      ) : (dur.isPopular || dur.isDefault) ? (
                        <View style={styles.durationBadge}>
                          <Text style={styles.durationBadgeText}>
                            {dur.isDefault ? 'Default' : 'Popular'}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.durationCardPriceRow}>
                      <Text style={[styles.durationCardPrice, selected && styles.durationCardPriceSelected]}>
                        ₹{Math.round(Number(dur.price)).toLocaleString('en-IN')}
                      </Text>
                      {hasMrp ? (
                        <Text style={[styles.durationCardMrp, selected && styles.durationCardMrpSelected]}>
                          ₹{Math.round(Number(dur.originalPrice)).toLocaleString('en-IN')}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Select Service Duration — Dynamic Hourly / Interval options */}
        {durations.length === 0 && intervalDurationOptions.length > 1 ? (
          <View style={styles.sectionCard}>
            <View style={styles.durationSectionHeader}>
              <Text style={styles.sectionTitle}>{t('selectServiceDuration')}</Text>
              <Text style={styles.durationSectionHint}>Price updates live</Text>
            </View>
            <View style={styles.durationCardsGrid}>
              {intervalDurationOptions.map((mins) => {
                const selected = (selectedIntervalMinutes ?? intervalDurationOptions[0]) === mins;
                const estPrice = Math.round(
                  computeIntervalPriceForMinutes(mins, serviceDetail) ??
                    Number(serviceDetail?.basePrice ?? serviceDetail?.startingPrice ?? 0)
                );
                const readable = formatReadableDuration(mins);
                const isDefault = Number(serviceDetail?.defaultDurationMinutes || 0) === mins;
                return (
                  <Pressable
                    key={mins}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[styles.durationCard, selected && styles.durationCardSelected]}
                    onPress={() => handleSelectIntervalMinutes(mins, estPrice)}
                  >
                    <View style={styles.durationCardTopRow}>
                      <Text style={[styles.durationCardLabel, selected && styles.durationCardLabelSelected]}>
                        {readable}
                      </Text>
                      {selected ? (
                        <View style={styles.durationCheckCircle}>
                          <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                        </View>
                      ) : isDefault ? (
                        <View style={styles.durationBadge}>
                          <Text style={styles.durationBadgeText}>Default</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.durationCardPriceRow}>
                      <Text style={[styles.durationCardPrice, selected && styles.durationCardPriceSelected]}>
                        ₹{estPrice.toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Backend Packages (only if configured) */}
        {packages.length > 0 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('selectPackage')}</Text>
            {packages.map((pkg) => {
              const selected = selectedPackage?.packageId === pkg.packageId;
              return (
                <Pressable
                  key={pkg.packageId}
                  style={[styles.packageRow, selected && styles.packageRowSelected]}
                  onPress={() =>
                    setSelectedPackage(selected ? null : pkg)
                  }
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.packageTitle}>{pkg.name}</Text>
                    {pkg.description ? (
                      <Text style={styles.packageDesc}>{pkg.description}</Text>
                    ) : null}
                    {Array.isArray(pkg.inclusions) && pkg.inclusions.length > 0 ? (
                      <Text style={styles.packageInclusions}>
                        {pkg.inclusions.join(' • ')}
                      </Text>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.packagePrice}>₹{Math.round(pkg.price)}</Text>
                    <Text style={styles.packageMins}>
                      {pkg.durationMins} {t('mins')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Optional Multi-variant Sub-services ONLY for legacy multi-option services */}
        {legacySubServices.length > 1 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Service Variant</Text>
            <View style={styles.chipsWrap}>
              {legacySubServices.map((sub) => {
                const selected = selectedLegacySub?.subServiceId === sub.subServiceId;
                return (
                  <Pressable
                    key={sub.subServiceId}
                    style={[styles.optionChip, selected && styles.optionChipSelected]}
                    onPress={() => setSelectedLegacySub(sub)}
                  >
                    <Text style={[styles.optionChipTitle, selected && styles.optionChipTitleSelected]}>
                      {sub.name}
                    </Text>
                    <Text style={[styles.optionChipPrice, selected && styles.optionChipTitleSelected]}>
                      ₹{Math.round(sub.basePrice)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Addons */}
        {availableAddons.length > 0 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('optionalAddons')}</Text>
            <View style={styles.chipsWrap}>
              {availableAddons.map((addon) => {
                const selected = selectedAddons.some((a) => a.addonId === addon.addonId);
                return (
                  <Pressable
                    key={addon.addonId}
                    style={[styles.optionChip, selected && styles.optionChipSelected]}
                    onPress={() => toggleAddon(addon)}
                  >
                    <Text style={[styles.optionChipTitle, selected && styles.optionChipTitleSelected]}>
                      {selected ? '✓ ' : '+ '}
                      {addon.name}
                    </Text>
                    <Text style={[styles.optionChipPrice, selected && styles.optionChipTitleSelected]}>
                      ₹{Math.round(addon.price)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Always-Visible What's Included Section */}
        <ServiceScopeCard
          testID="whats-included-section"
          title={t('whatsIncluded')}
          tasks={serviceScope.included}
          included={true}
          emptyLabel={t('serviceScopeNotSpecified')}
        />

        {/* Always-Visible What's Not Included Section */}
        <ServiceScopeCard
          testID="whats-not-included-section"
          title={t('whatsNotIncluded')}
          hint={serviceScope.excluded.length > 0 ? t('excludedFromPriceHint') : undefined}
          tasks={serviceScope.excluded}
          included={false}
          emptyLabel={t('serviceScopeNotSpecified')}
        />

        {/* How It Works (when configured by backend) */}
        {(serviceDetail?.howItWorks ?? []).length > 0 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>{t('howItWorks')}</Text>
            <View style={{ gap: 10 }}>
              {serviceDetail!.howItWorks.map((step, idx) => (
                <View key={step.stepId || idx} style={styles.stepRow}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepBadgeText}>{step.stepNumber || idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    {step.description ? (
                      <Text style={styles.stepDesc}>{step.description}</Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Important Notes & Cancellation Policy */}
        <View style={styles.sectionCard} testID="notes-policy-section">
          <Text style={styles.sectionTitle}>{t('thingsToKnow')}</Text>
          <View style={{ gap: 10 }}>
            {(serviceDetail?.instructions ?? []).map((inst, idx) => (
              <View key={inst.instructionId || idx} style={styles.featureRow}>
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={PRIMARY_BLUE}
                  style={styles.scopeRowIcon}
                />
                <View style={styles.scopeRowTextWrap}>
                  <Text style={styles.featureTitle}>{inst.title}</Text>
                  {inst.description ? (
                    <Text style={styles.stepDesc}>{inst.description}</Text>
                  ) : null}
                </View>
              </View>
            ))}
            <View style={styles.featureRow}>
              <Ionicons
                name="shield-checkmark-outline"
                size={18}
                color={PRIMARY_BLUE}
                style={styles.scopeRowIcon}
              />
              <Text style={[styles.trustLine, styles.scopeRowTextWrap]}>
                {t('verifiedProfessionals')}
              </Text>
            </View>
            {serviceDetail?.cancellationPolicy ? (
              <View style={styles.policyBox}>
                <Text style={styles.subHeading}>{t('cancellationPolicy')}</Text>
                <Text style={styles.stepDesc}>{serviceDetail.cancellationPolicy}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {/* Bottom Booking Action Bar */}
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View>
          <Text style={styles.bottomTotalLabel}>{t('estimatedTotal')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.bottomTotalPrice}>
              ₹{Math.round(displayTotalPayable).toLocaleString('en-IN')}
            </Text>
            {quoteLoading ? <ActivityIndicator size="small" color={PRIMARY_BLUE} /> : null}
          </View>
        </View>

        <TouchableOpacity
          style={[
            styles.addCartBtn,
            inCart && styles.addCartBtnActive,
            isServiceUnavailable && styles.addCartBtnDisabled,
          ]}
          onPress={handleToggleAddToCart}
          disabled={isServiceUnavailable}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={inCart ? t('inCart') : t('addToCart')}
        >
          <Ionicons
            name={inCart ? 'checkmark-circle' : 'cart-outline'}
            size={16}
            color={inCart ? '#15803D' : PRIMARY_BLUE}
          />
          <Text style={[styles.addCartBtnText, inCart && styles.addCartBtnTextActive]}>
            {inCart ? t('inCart') : t('addToCart')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          testID="service-book-now-button"
          style={[styles.bookNowBtn, isServiceUnavailable && styles.bookNowBtnDisabled]}
          onPress={handleBookNow}
          disabled={isServiceUnavailable}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('bookNow')}
        >
          <Text style={styles.bookNowText}>
            {isServiceUnavailable ? t('currentlyUnavailable') : t('bookNow')}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topSafeFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99,
  },
  loadingScreen: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  secondaryBtnText: {
    color: '#0F172A',
    fontWeight: '700',
  },
  topHeader: {
    backgroundColor: PRIMARY_BLUE,
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  headerNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerNavTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  headerRight: {
    flexDirection: 'row',
    gap: 8,
  },
  heroWrap: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
  },
  unavailableBanner: {
    margin: 16,
    marginBottom: 0,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unavailableText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#B91C1C',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 14,
    marginTop: 12,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  excludedSectionCard: {
    backgroundColor: '#FCFDFE',
    borderColor: '#E2E8F0',
  },
  serviceTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 26,
  },
  serviceSubtitle: {
    fontSize: 13.5,
    color: '#475569',
    marginTop: 10,
    lineHeight: 19,
  },
  description: {
    fontSize: 13.5,
    color: '#334155',
    marginTop: 6,
    lineHeight: 20,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  priceValue: {
    fontSize: 22,
    fontWeight: '800',
    color: PRIMARY_BLUE,
  },
  metaBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF4FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  quantityLabel: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 38,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF4FF',
  },
  stepperVal: {
    minWidth: 36,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  durationSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  durationSectionHint: {
    fontSize: 11.5,
    fontWeight: '600',
    color: PRIMARY_BLUE,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  durationCardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  durationCard: {
    width: '48%',
    flexGrow: 1,
    minWidth: 140,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DBEAFE',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  durationCardSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: PRIMARY_BLUE,
    shadowColor: '#155EEF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  durationCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  durationCardLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  durationCardLabelSelected: {
    color: '#1E3A8A',
  },
  durationCheckCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: PRIMARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  durationBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  durationCardPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  durationCardPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: PRIMARY_BLUE,
  },
  durationCardPriceSelected: {
    color: '#1E40AF',
  },
  durationCardMrp: {
    fontSize: 12,
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  durationCardMrpSelected: {
    color: '#64748B',
  },
  optionChip: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  optionChipSelected: {
    borderColor: PRIMARY_BLUE,
    backgroundColor: PRIMARY_BLUE,
  },
  optionChipTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  optionChipPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  optionChipTitleSelected: {
    color: '#FFFFFF',
  },
  packageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 8,
    gap: 10,
  },
  packageRowSelected: {
    borderColor: PRIMARY_BLUE,
    backgroundColor: '#EEF4FF',
  },
  packageTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  packageDesc: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
  },
  packageInclusions: {
    fontSize: 12,
    color: PRIMARY_BLUE,
    marginTop: 4,
    fontWeight: '600',
  },
  packagePrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  packageMins: {
    fontSize: 11.5,
    color: '#64748B',
  },
  scopeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  scopeIconBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  includedIconBadge: {
    backgroundColor: '#DCFCE7',
  },
  excludedIconBadge: {
    backgroundColor: '#FEE2E2',
  },
  scopeHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
  },
  scopeHint: {
    fontSize: 12.5,
    color: '#64748B',
    marginBottom: 8,
    lineHeight: 17,
  },
  scopeList: {
    gap: 10,
  },
  scopeRowIcon: {
    marginTop: 1,
  },
  scopeRowTextWrap: {
    flex: 1,
  },
  notSpecifiedText: {
    fontSize: 13.5,
    color: '#64748B',
    fontStyle: 'italic',
  },
  excludedFeatureTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
    lineHeight: 19,
  },
  trustLine: {
    fontSize: 13,
    fontWeight: '600',
    color: PRIMARY_BLUE,
    lineHeight: 18,
  },
  subHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: PRIMARY_BLUE,
  },
  stepTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  stepDesc: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 18,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  featureTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  policyBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 4,
    gap: 4,
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  bottomTotalLabel: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
  bottomTotalPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
  },
  addCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: PRIMARY_BLUE,
    backgroundColor: '#EFF4FF',
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 12,
    minHeight: 50,
  },
  addCartBtnActive: {
    borderColor: '#16A34A',
    backgroundColor: '#DCFCE7',
  },
  addCartBtnDisabled: {
    opacity: 0.5,
  },
  addCartBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: PRIMARY_BLUE,
  },
  addCartBtnTextActive: {
    color: '#15803D',
  },
  bookNowBtn: {
    flex: 1,
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  bookNowBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  bookNowText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
