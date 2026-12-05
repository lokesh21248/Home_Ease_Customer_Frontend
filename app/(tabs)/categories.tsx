import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BookableService } from '../../src/api/client';
import { CartSummaryBar } from '../../src/components/common/CartSummaryBar';
import { getHeaderTopPadding, getScrollBottomPadding } from '../../src/constants/layout';
import { useCart } from '../../src/context/CartContext';
import { useServices } from '../../src/hooks/useServices';
import { useUserLocation } from '../../src/hooks/useUserLocation';
import { useLanguage } from '../../src/i18n';

const HORIZONTAL_PADDING = 16;
const GRID_GAP = 12;
const NUM_COLUMNS = 2;
const PRIMARY_BLUE = '#155EEF';

type FilterMode = 'ALL' | 'INSTANT' | 'SCHEDULED' | 'FEATURED';

function formatServicePrice(
  service: BookableService,
  t: (key: string) => string
): string {
  const value = Number(service.basePrice ?? service.startingPrice ?? 0);
  if (!Number.isFinite(value) || value <= 0) return t('bookNow');
  const priceText = `₹${Math.round(value)}`;
  if (service.pricingType === 'HOURLY') return `${priceText} ${t('perHour')}`;
  if (service.pricingType === 'STARTING_FROM') return `${t('startingFrom')} ${priceText}`;
  return priceText;
}

export default function AllServicesScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { bookingType: initialBookingType } = useLocalSearchParams<{ bookingType?: string }>();
  const { language, toggleLanguage, t } = useLanguage();
  const { cart, addServiceToCart, removeServiceFromCart, isServiceSelected } = useCart();
  const userLoc = useUserLocation();
  const activePincode = (cart.selectedAddress?.pincode || userLoc.address?.pincode || '').replace(/\D/g, '');

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>(() => {
    const normalized = String(initialBookingType || '').toUpperCase();
    if (normalized === 'INSTANT' || normalized === 'SCHEDULED') return normalized;
    return 'ALL';
  });

  useEffect(() => {
    const normalized = String(initialBookingType || '').toUpperCase();
    if (normalized === 'INSTANT' || normalized === 'SCHEDULED') {
      setFilterMode(normalized);
    }
  }, [initialBookingType]);

  const cardWidth = Math.floor(
    (screenWidth - HORIZONTAL_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS
  );

  const {
    data: services = [],
    isLoading,
    isError,
    isRefetching,
    refetch,
  } = useServices(activePincode);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (filterMode === 'FEATURED' && !svc.isFeatured) return false;
      if (filterMode === 'INSTANT' || filterMode === 'SCHEDULED') {
        const types = Array.isArray(svc.bookingTypes)
          ? svc.bookingTypes.map((bt) => String(bt).toUpperCase())
          : ['INSTANT', 'SCHEDULED'];
        if (!types.includes(filterMode)) return false;
      }
      if (!q) return true;
      const haystack = `${svc.name} ${svc.shortDescription || ''} ${svc.description || ''} ${svc.slug || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [services, search, filterMode]);

  const handleOpenService = (item: BookableService) => {
    router.push({
      pathname: '/service/[id]',
      params: {
        id: item.serviceId,
        name: item.name,
        image: item.imageUrl || undefined,
      },
    });
  };

  const headerTopPadding = getHeaderTopPadding(insets.top, 10);
  const bottomScrollPadding = getScrollBottomPadding(insets.bottom);

  const filters: { key: FilterMode; label: string }[] = [
    { key: 'ALL', label: t('filterAll') },
    { key: 'INSTANT', label: t('filterInstant') },
    { key: 'SCHEDULED', label: t('filterScheduled') },
    { key: 'FEATURED', label: t('filterFeatured') },
  ];

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={[styles.topBarFill, { height: insets.top, backgroundColor: PRIMARY_BLUE }]} />

      <View style={[styles.headerContainer, { paddingTop: headerTopPadding }]}>
        <View style={styles.headerTopRow}>
          <View style={styles.headerTitleCol}>
            <Text style={styles.headerTitle}>{t('allServices')}</Text>
            <Text style={styles.headerSubtitle}>{t('servicesSubtitle')}</Text>
          </View>
          <Pressable
            style={styles.langPill}
            onPress={() => void toggleLanguage()}
            accessibilityRole="button"
            accessibilityLabel="Switch language between English and Telugu"
          >
            <Text style={[styles.langText, language === 'en' && styles.langActive]}>EN</Text>
            <Text style={styles.langSep}>|</Text>
            <Text style={[styles.langText, language === 'te' && styles.langActive]}>తె</Text>
          </Pressable>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={PRIMARY_BLUE} />
          <TextInput
            style={styles.searchInput}
            placeholder={t('searchPlaceholder')}
            placeholderTextColor="#64748B"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {filters.map((chip) => {
            const active = filterMode === chip.key;
            return (
              <Pressable
                key={chip.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilterMode(chip.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {isLoading && services.length === 0 ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={PRIMARY_BLUE} />
          <Text style={styles.centerText}>{t('loadingServices')}</Text>
        </View>
      ) : isError && services.length === 0 ? (
        <View style={styles.centerContainer}>
          <Ionicons name="cloud-offline-outline" size={44} color="#94A3B8" />
          <Text style={styles.centerText}>{t('noServicesFound')}</Text>
          <Pressable style={styles.retryButton} onPress={() => refetch()}>
            <Text style={styles.retryButtonText}>{t('retry')}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={filteredServices}
          keyExtractor={(item) => item.serviceId}
          numColumns={NUM_COLUMNS}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: bottomScrollPadding + (cart.items.length > 0 ? 78 : 0) },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                void refetch();
              }}
              colors={[PRIMARY_BLUE]}
              tintColor={PRIMARY_BLUE}
            />
          }
          renderItem={({ item }) => {
            const priceLabel = formatServicePrice(item, t);
            const mins = Number(item.estimatedMinutes ?? 60);
            const supportsInstant =
              !item.bookingTypes ||
              item.bookingTypes.map((bt) => String(bt).toUpperCase()).includes('INSTANT');
            const inCart = isServiceSelected(item.serviceId);

            return (
              <Pressable
                style={({ pressed }) => [
                  styles.card,
                  { width: cardWidth },
                  pressed && styles.cardPressed,
                ]}
                onPress={() => handleOpenService(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${priceLabel}`}
              >
                <View style={styles.imageWrap}>
                  {item.imageUrl ? (
                    <Image
                      source={{ uri: item.imageUrl }}
                      style={styles.cardImage}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <View style={styles.placeholderImage}>
                      <Ionicons name="construct-outline" size={30} color={PRIMARY_BLUE} />
                    </View>
                  )}
                  {supportsInstant ? (
                    <View style={styles.instantBadge}>
                      <Ionicons name="flash" size={11} color="#FFFFFF" />
                      <Text style={styles.instantBadgeText}>{t('filterInstant')}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.cardContent}>
                  <Text style={styles.serviceTitle} numberOfLines={2}>
                    {item.name}
                  </Text>
                  {item.shortDescription ? (
                    <Text style={styles.serviceShort} numberOfLines={1}>
                      {item.shortDescription}
                    </Text>
                  ) : null}

                  <View style={styles.metaRow}>
                    <Ionicons name="time-outline" size={13} color="#64748B" />
                    <Text style={styles.durationText}>
                      {mins} {t('mins')}
                    </Text>
                  </View>

                  <View style={styles.footerRow}>
                    <Text style={styles.priceText} numberOfLines={1}>
                      {priceLabel}
                    </Text>
                    <Pressable
                      style={[styles.cartChip, inCart && styles.cartChipActive]}
                      onPress={(e) => {
                        e.stopPropagation();
                        if (inCart) {
                          removeServiceFromCart(item.serviceId);
                        } else {
                          addServiceToCart(item);
                        }
                      }}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={inCart ? t('inCart') : t('addToCart')}
                    >
                      <Ionicons
                        name={inCart ? 'checkmark' : 'add'}
                        size={14}
                        color={inCart ? '#15803D' : PRIMARY_BLUE}
                      />
                      <Text style={[styles.cartChipText, inCart && styles.cartChipTextActive]}>
                        {inCart ? t('inCart') : 'Cart'}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="search-outline" size={40} color="#94A3B8" />
              <Text style={styles.emptyTitle}>{t('noServicesFound')}</Text>
              <Text style={styles.emptySub}>{t('emptySearchSub')}</Text>
              {(search.trim().length > 0 || filterMode !== 'ALL') && (
                <Pressable
                  style={styles.retryButton}
                  onPress={() => {
                    setSearch('');
                    setFilterMode('ALL');
                  }}
                >
                  <Text style={styles.retryButtonText}>{t('clearSearch')}</Text>
                </Pressable>
              )}
            </View>
          }
        />
      )}

      <CartSummaryBar bottomOffset={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBarFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99,
  },
  headerContainer: {
    backgroundColor: PRIMARY_BLUE,
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingBottom: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  headerTitleCol: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.88)',
    marginTop: 2,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    gap: 4,
  },
  langText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  langActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  langSep: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    gap: 10,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    height: '100%',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  filterChipActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  filterChipTextActive: {
    color: PRIMARY_BLUE,
  },
  listContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: 16,
  },
  columnWrapper: {
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  imageWrap: {
    width: '100%',
    height: 118,
    backgroundColor: '#EEF4FF',
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  placeholderImage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF4FF',
  },
  instantBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  instantBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardContent: {
    padding: 12,
    gap: 6,
  },
  serviceTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 20,
    minHeight: 40,
  },
  serviceShort: {
    fontSize: 12,
    color: '#64748B',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  durationText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 6,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    flexShrink: 1,
  },
  bookBtn: {
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bookBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cartChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderWidth: 1.2,
    borderColor: PRIMARY_BLUE,
    backgroundColor: '#EFF4FF',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    minHeight: 32,
  },
  cartChipActive: {
    borderColor: '#16A34A',
    backgroundColor: '#DCFCE7',
  },
  cartChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PRIMARY_BLUE,
  },
  cartChipTextActive: {
    color: '#15803D',
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  centerText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 6,
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  retryButtonText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
});
