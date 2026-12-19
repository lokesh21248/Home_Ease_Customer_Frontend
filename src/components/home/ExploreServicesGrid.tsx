import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { BookableService } from '../../api/client';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';

export interface ExploreServicesGridProps {
  services?: BookableService[];
  featuredServices?: BookableService[];
  searchQuery?: string;
  isLoading?: boolean;
  isError?: boolean;
  maxItems?: number;
  onRetry?: () => void;
  onSelectService?: (service: BookableService) => void;
  onViewAllPress?: () => void;
  onClearSearch?: () => void;
}

const PRIMARY_BLUE = '#155EEF';

function formatPriceLabel(
  price: number | undefined,
  pricingType: BookableService['pricingType'],
  t: (k: string) => string
): string {
  const num = Number(price ?? 0);
  if (!Number.isFinite(num) || num <= 0) return '';
  const formatted = `₹${Math.round(num)}`;
  if (pricingType === 'HOURLY') return `${formatted} ${t('perHour')}`;
  if (pricingType === 'STARTING_FROM') return `${t('startingFrom')} ${formatted}`;
  return formatted;
}

function ServiceGridCard({
  service,
  cardWidth,
  inCart,
  onPress,
  onToggleCart,
}: {
  service: BookableService;
  cardWidth: number;
  inCart: boolean;
  onPress: (svc: BookableService) => void;
  onToggleCart: (svc: BookableService) => void;
}) {
  const { t } = useLanguage();
  const displayPrice = Number(service.basePrice ?? service.startingPrice ?? 0);
  const durationMins = Number(service.estimatedMinutes);
  const priceText = formatPriceLabel(displayPrice, service.pricingType, t);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        { width: cardWidth },
        pressed && styles.cardPressed,
      ]}
      onPress={() => onPress(service)}
      accessibilityRole="button"
      accessibilityLabel={`${service.name}, ${priceText}`}
    >
      <View style={styles.imageWrap}>
        {service.imageUrl ? (
          <Image
            source={{ uri: service.imageUrl }}
            style={styles.cardImage}
            contentFit="cover"
            contentPosition="center"
            transition={150}
          />
        ) : (
          <View style={styles.imageFallback}>
            <Ionicons name="construct-outline" size={28} color={PRIMARY_BLUE} />
          </View>
        )}
        {service.isFeatured ? (
          <View style={styles.featuredBadge}>
            <Ionicons name="sparkles" size={10} color="#FFFFFF" />
          </View>
        ) : null}
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.serviceName} numberOfLines={2}>
          {service.name}
        </Text>

        {service.shortDescription ? (
          <Text style={styles.shortDesc} numberOfLines={1}>
            {service.shortDescription}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          {durationMins > 0 ? <View style={styles.durationPill}>
            <Ionicons name="time-outline" size={12} color="#475569" />
            <Text style={styles.durationText}>
              {durationMins} {t('mins')}
            </Text>
          </View> : null}
          {typeof service.rating === 'number' && service.rating > 0 ? (
            <View style={styles.ratingInline}>
              <Ionicons name="star" size={12} color="#F59E0B" />
              <Text style={styles.ratingText}>{service.rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.priceText} numberOfLines={1}>
            {priceText}
          </Text>
          <Pressable
            style={[styles.cartChip, inCart && styles.cartChipActive]}
            onPress={(e) => {
              e.stopPropagation();
              onToggleCart(service);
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
}

export function ExploreServicesGrid({
  services = [],
  featuredServices = [],
  searchQuery = '',
  isLoading = false,
  isError = false,
  maxItems,
  onRetry,
  onSelectService,
  onViewAllPress,
  onClearSearch,
}: ExploreServicesGridProps) {
  const { width: screenWidth } = useWindowDimensions();
  const { t } = useLanguage();
  const { addServiceToCart, removeServiceFromCart, isServiceSelected } = useCart();

  const handleToggleCart = (service: BookableService) => {
    if (isServiceSelected(service.serviceId)) {
      removeServiceFromCart(service.serviceId);
    } else if (!service.estimatedMinutes || !(Number(service.basePrice) > 0)) {
      handlePress(service);
    } else {
      addServiceToCart(service);
    }
  };

  const GAP = 12;
  const HORIZONTAL_PAD = 16;
  const cardWidth = Math.floor((screenWidth - HORIZONTAL_PAD * 2 - GAP) / 2);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredServices = useMemo(() => {
    const base = Array.isArray(services) ? services : [];
    const matched = normalizedQuery
      ? base.filter((svc) => {
          const haystack = `${svc.name} ${svc.shortDescription || ''} ${svc.description || ''} ${svc.slug || ''}`.toLowerCase();
          return haystack.includes(normalizedQuery);
        })
      : base;
    return typeof maxItems === 'number' ? matched.slice(0, maxItems) : matched;
  }, [services, normalizedQuery, maxItems]);

  const rows = useMemo(() => {
    const chunked: BookableService[][] = [];
    for (let i = 0; i < filteredServices.length; i += 2) {
      chunked.push(filteredServices.slice(i, i + 2));
    }
    return chunked;
  }, [filteredServices]);

  const handlePress = (service: BookableService) => {
    if (onSelectService) {
      onSelectService(service);
      return;
    }
    router.push({
      pathname: '/service/[id]',
      params: {
        id: service.serviceId,
        name: service.name,
        image: service.imageUrl || undefined,
      },
    });
  };

  const handleViewAll = () => {
    if (onViewAllPress) onViewAllPress();
    else router.push('/(tabs)/categories');
  };

  return (
    <View style={styles.container}>
      {/* Featured Services Carousel — only rendered when backend returns configured featured services and no search filter is active */}
      {!normalizedQuery && featuredServices.length > 0 ? (
        <View style={styles.featuredSection}>
          <View style={styles.headerRow}>
            <View style={styles.headerTitleRow}>
              <View style={styles.titleAccentBar} />
              <Text style={styles.sectionTitle}>{t('featuredServices')}</Text>
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.featuredScroll}
          >
            {featuredServices.map((svc) => (
              <ServiceGridCard
                key={`featured-${svc.serviceId}`}
                service={svc}
                cardWidth={Math.min(200, Math.round(screenWidth * 0.48))}
                inCart={isServiceSelected(svc.serviceId)}
                onPress={handlePress}
                onToggleCart={handleToggleCart}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* All Services Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <View style={styles.titleAccentBar} />
          <Text style={styles.sectionTitle}>{t('allServices')}</Text>
        </View>

        <Pressable
          onPress={handleViewAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('viewAll')}
        >
          <Text style={styles.viewAllText}>{t('viewAll')} →</Text>
        </Pressable>
      </View>

      {isLoading && services.length === 0 ? (
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color={PRIMARY_BLUE} />
          <Text style={styles.stateText}>{t('loadingServices')}</Text>
        </View>
      ) : isError && services.length === 0 ? (
        <View style={styles.stateBox}>
          <Ionicons name="cloud-offline-outline" size={28} color="#94A3B8" />
          <Text style={styles.stateText}>{t('noServicesFound')}</Text>
          {onRetry ? (
            <Pressable style={styles.actionBtn} onPress={onRetry}>
              <Text style={styles.actionBtnText}>{t('retry')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : filteredServices.length === 0 ? (
        <View style={styles.stateBox}>
          <Ionicons name="search-outline" size={28} color="#94A3B8" />
          <Text style={styles.stateText}>{t('noServicesFound')}</Text>
          {normalizedQuery && onClearSearch ? (
            <Pressable style={styles.actionBtn} onPress={onClearSearch}>
              <Text style={styles.actionBtnText}>{t('clearSearch')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={styles.gridContainer}>
          {rows.map((row, rowIdx) => (
            <View key={`svc-row-${rowIdx}`} style={styles.gridRow}>
              {row.map((svc) => (
                <ServiceGridCard
                  key={svc.serviceId}
                  service={svc}
                  cardWidth={cardWidth}
                  inCart={isServiceSelected(svc.serviceId)}
                  onPress={handlePress}
                  onToggleCart={handleToggleCart}
                />
              ))}
              {row.length < 2 ? <View style={{ width: cardWidth }} /> : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    marginBottom: 16,
  },
  featuredSection: {
    marginBottom: 18,
  },
  featuredScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: PRIMARY_BLUE,
    marginRight: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  viewAllText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: PRIMARY_BLUE,
  },
  gridContainer: {
    paddingHorizontal: 16,
    gap: 12,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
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
    aspectRatio: 1,
    maxHeight: 200,
    overflow: 'hidden',
    backgroundColor: '#EEF4FF',
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF4FF',
  },
  featuredBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  cardBody: {
    padding: 12,
    gap: 6,
  },
  serviceName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 19,
    minHeight: 38,
  },
  shortDesc: {
    fontSize: 12,
    color: '#64748B',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  durationText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  ratingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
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
    fontSize: 11.5,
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
  stateBox: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  stateText: {
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
  },
  actionBtn: {
    marginTop: 4,
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  actionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
