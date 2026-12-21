import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { BookableService } from '../../api/client';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';

export interface ExploreServicesGridProps {
  services?: BookableService[];
  featuredServices?: BookableService[];
  activePincode?: string;
  isLoading?: boolean;
  isError?: boolean;
  maxItems?: number;
  onRetry?: () => void;
  onSelectService?: (service: BookableService) => void;
  onViewAllPress?: () => void;
  onChangeLocation?: () => void;
}

const PRIMARY_BLUE = '#075EE7';
const BRAND_BLUE_COMPAT = '#155EEF';
const SELECTED_GREEN = '#16A34A';
const TEXT_DARK = '#0C1734';
const SECONDARY_GREY = '#5B677D';
const IMAGE_PLACEHOLDER_BG = '#F2F6FC';
const CARD_WHITE = '#FFFFFF';
const CARD_BORDER = '#E6ECF5';
const HORIZONTAL_PADDING = 16;
const COLUMN_GAP = 8;
const ROW_GAP = 10;
const FONT = Typography.fontFamily;

function getServiceTradeIcon(name?: string): keyof typeof Ionicons.glyphMap {
  const lower = (name || '').toLowerCase();
  if (lower.includes('ac') || lower.includes('cool') || lower.includes('jet')) return 'snow-outline';
  if (lower.includes('bath') || lower.includes('toilet') || lower.includes('descale')) return 'water-outline';
  if (lower.includes('electr') || lower.includes('switch') || lower.includes('socket') || lower.includes('fan')) return 'flash-outline';
  if (lower.includes('plumb') || lower.includes('tap') || lower.includes('pipe')) return 'build-outline';
  if (lower.includes('paint')) return 'color-palette-outline';
  if (lower.includes('carpent')) return 'hammer-outline';
  if (lower.includes('pest')) return 'bug-outline';
  if (lower.includes('massage') || lower.includes('spa')) return 'heart-outline';
  if (lower.includes('clean') || lower.includes('sofa') || lower.includes('kitchen')) return 'home-outline';
  return 'construct-outline';
}

function formatCompactPrice(
  price: number | undefined,
  pricingType: BookableService['pricingType'],
  t: (k: string) => string
): string {
  const num = Number(price ?? 0);
  if (!Number.isFinite(num) || num <= 0) return t('bookNow');
  const formatted = `₹${Math.round(num)}`;
  if (pricingType === 'HOURLY') return `${formatted}/hr`;
  if (pricingType === 'STARTING_FROM') return `${formatted}+`;
  return formatted;
}

async function triggerLightHaptic() {
  if (Platform.OS === 'web') return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Ignore on platforms/simulators without haptics engine
  }
}

function ServiceGridCard({
  service,
  cardWidth,
  inCart,
  fontScale,
  onPress,
  onToggleCart,
}: {
  service: BookableService;
  cardWidth: number;
  inCart: boolean;
  fontScale: number;
  onPress: (svc: BookableService) => void;
  onToggleCart: (svc: BookableService) => void;
}) {
  const { t } = useLanguage();
  const [imgFailed, setImgFailed] = useState(false);

  const cardScale = useRef(new Animated.Value(1)).current;
  const addScale = useRef(new Animated.Value(1)).current;

  const displayPrice = Number(service.basePrice ?? service.startingPrice ?? 0);
  const priceLabel = formatCompactPrice(displayPrice, service.pricingType, t);
  const hasRemoteImage = Boolean(service.imageUrl && !imgFailed);

  const isCompactCard = cardWidth < 98;
  const cardPad = isCompactCard ? 6.5 : 8;
  const imageSize = Math.max(48, Math.floor(cardWidth - cardPad * 2 - 2));
  const lineHeight = isCompactCard ? 16 : 17;
  const titleHeight = Math.ceil(lineHeight * 2 * Math.max(1, fontScale));
  const addBtnSize = isCompactCard ? 27 : 29;
  const hasPositivePrice = Number.isFinite(displayPrice) && displayPrice > 0;
  const numericPrice = hasPositivePrice
    ? `₹${Math.round(displayPrice)}${service.pricingType === 'STARTING_FROM' ? '+' : ''}`
    : t('bookNow');
  const isHourly = hasPositivePrice && service.pricingType === 'HOURLY';

  const handleCardPressIn = () => {
    Animated.spring(cardScale, {
      toValue: 0.975,
      speed: 30,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  const handleCardPressOut = () => {
    Animated.spring(cardScale, {
      toValue: 1,
      speed: 26,
      bounciness: 4,
      useNativeDriver: true,
    }).start();
  };

  const handleAddPress = () => {
    Animated.sequence([
      Animated.spring(addScale, {
        toValue: 0.84,
        speed: 42,
        bounciness: 0,
        useNativeDriver: true,
      }),
      Animated.spring(addScale, {
        toValue: 1,
        speed: 24,
        bounciness: 8,
        useNativeDriver: true,
      }),
    ]).start();
    onToggleCart(service);
  };

  return (
    <Animated.View
      testID={`service-card-${service.serviceId}`}
      style={[
        styles.card,
        inCart && styles.cardSelected,
        {
          width: cardWidth,
          transform: [{ scale: cardScale }],
        },
      ]}
    >
      <View style={[styles.cardInner, isCompactCard && styles.cardInnerCompact]}>
        <Pressable
          onPressIn={handleCardPressIn}
          onPressOut={handleCardPressOut}
          onPress={() => onPress(service)}
          accessibilityRole="button"
          accessibilityLabel={`${service.name}, ${priceLabel}`}
        >
          <View style={styles.cardMainTap}>
            <View style={[styles.imageContainer, { height: imageSize }]}>
              {hasRemoteImage ? (
                <Image
                  source={{ uri: service.imageUrl }}
                  style={{ width: '100%', height: imageSize }}
                  contentFit="cover"
                  transition={150}
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <View style={[styles.iconFallback, { height: imageSize }]}>
                  <Ionicons
                    name={getServiceTradeIcon(service.name)}
                    size={26}
                    color={BRAND_BLUE_COMPAT}
                  />
                </View>
              )}
            </View>

            <View style={[styles.titleWrapper, { height: titleHeight }]}>
              <Text
                style={[styles.serviceName, isCompactCard && styles.serviceNameCompact]}
                numberOfLines={2}
                ellipsizeMode="tail"
                allowFontScaling
              >
                {service.name}
              </Text>
            </View>
          </View>
        </Pressable>

        <View style={styles.bottomActionRow}>
          <View style={styles.priceTapArea}>
            <Pressable
              onPressIn={handleCardPressIn}
              onPressOut={handleCardPressOut}
              onPress={() => onPress(service)}
            >
              <Text
                testID={`service-price-${service.serviceId}`}
                style={[styles.priceCurrent, isCompactCard && styles.priceCurrentCompact]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                allowFontScaling
              >
                {numericPrice}
                {isHourly ? <Text style={styles.priceUnit}>/hr</Text> : null}
              </Text>
            </Pressable>
          </View>

          <Animated.View style={{ transform: [{ scale: addScale }] }}>
            <Pressable
              testID={`service-add-${service.serviceId}`}
              onPress={handleAddPress}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={
                inCart
                  ? `${t('inCart')}: ${service.name}`
                  : `${t('addToCart')}: ${service.name}`
              }
            >
              <View
                style={[
                  styles.plusCircle,
                  {
                    width: addBtnSize,
                    height: addBtnSize,
                    borderRadius: addBtnSize / 2,
                  },
                  inCart && styles.plusCircleActive,
                ]}
              >
                <Ionicons
                  name={inCart ? 'checkmark' : 'add'}
                  size={isCompactCard ? 15 : 16}
                  color={CARD_WHITE}
                />
              </View>
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}

function SkeletonGrid({
  cardWidth,
  columns,
}: {
  cardWidth: number;
  columns: number;
}) {
  const pulseAnim = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.5,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const colIndices = Array.from({ length: columns }, (_, i) => i);

  return (
    <View style={styles.gridContainer}>
      {[0, 1].map((rowIdx) => (
        <View key={`sk-row-${rowIdx}`} style={styles.gridRow}>
          {colIndices.map((colIdx) => (
            <Animated.View
              key={`sk-${rowIdx}-${colIdx}`}
              style={[
                styles.card,
                styles.skeletonCard,
                { width: cardWidth, opacity: pulseAnim },
              ]}
            >
              <View style={styles.skeletonImage} />
              <View style={styles.skeletonTitleLine} />
              <View style={styles.skeletonTitleLineShort} />
              <View style={styles.skeletonBottomRow}>
                <View style={styles.skeletonPrice} />
                <View style={styles.skeletonBtn} />
              </View>
            </Animated.View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function ExploreServicesGrid({
  services = [],
  featuredServices = [],
  activePincode = '',
  isLoading = false,
  isError = false,
  maxItems = 12,
  onRetry,
  onSelectService,
  onViewAllPress,
  onChangeLocation,
}: ExploreServicesGridProps) {
  const { width, fontScale } = useWindowDimensions();
  const { t } = useLanguage();
  const { addServiceToCart, removeServiceFromCart, isServiceSelected } = useCart();

  const horizontalPadding = HORIZONTAL_PADDING;
  const gap = COLUMN_GAP;
  // Standard mobile screens (320dp+) render 3 columns; accessible fallback to 2 on ultra-narrow or large font scales
  const columns = width < 290 || fontScale > 1.35 ? 2 : 3;
  const rawCardWidth =
    (width - horizontalPadding * 2 - gap * (columns - 1)) / columns;
  const cardWidth = Math.max(
    72,
    Math.floor(rawCardWidth * 100) / 100
  );

  const orderedServices = useMemo(() => {
    const base = Array.isArray(services) ? services : [];
    const featuredIds = new Set(featuredServices.map((s) => s.serviceId));
    const sorted = [...base].sort((a, b) => {
      const aFeat = a.isFeatured || featuredIds.has(a.serviceId) ? 0 : 1;
      const bFeat = b.isFeatured || featuredIds.has(b.serviceId) ? 0 : 1;
      if (aFeat !== bFeat) return aFeat - bFeat;
      const orderDiff = Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0);
      if (orderDiff !== 0) return orderDiff;
      return a.name.localeCompare(b.name);
    });
    return typeof maxItems === 'number' ? sorted.slice(0, maxItems) : sorted;
  }, [services, featuredServices, maxItems]);

  const rows = useMemo(() => {
    const chunked: BookableService[][] = [];
    for (let i = 0; i < orderedServices.length; i += columns) {
      chunked.push(orderedServices.slice(i, i + columns));
    }
    return chunked;
  }, [orderedServices, columns]);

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

  const handleToggleCart = (service: BookableService) => {
    if (isServiceSelected(service.serviceId)) {
      removeServiceFromCart(service.serviceId);
      void triggerLightHaptic();
    } else {
      addServiceToCart(service);
      void triggerLightHaptic();
    }
  };

  const handleViewAll = () => {
    if (onViewAllPress) onViewAllPress();
    else router.push('/(tabs)/categories');
  };

  const cleanPin = (activePincode || '').replace(/\D/g, '');

  return (
    <View style={styles.container} testID="home-explore-services">
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {t('exploreServicesTitle')}
        </Text>

        <Pressable
          onPress={handleViewAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="View all explore services"
        >
          <View style={styles.viewAllButton}>
            <Text style={styles.viewAllText}>{t('viewAll')} →</Text>
          </View>
        </Pressable>
      </View>

      <View style={styles.gridOuter}>
        {isLoading && services.length === 0 ? (
          <SkeletonGrid cardWidth={cardWidth} columns={columns} />
        ) : isError && services.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="cloud-offline-outline" size={28} color="#EF4444" />
            <Text style={styles.errorTitle}>{t('unableToLoadServices')}</Text>
            <Text style={styles.stateText}>{t('apiErrorSubtitle')}</Text>
            {onRetry ? (
              <Pressable onPress={onRetry}>
                <View style={styles.retryButton}>
                  <Text style={styles.retryText}>{t('retry')}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : orderedServices.length === 0 && cleanPin.length === 6 ? (
          <View style={styles.stateBox}>
            <Ionicons name="location-outline" size={28} color={PRIMARY_BLUE} />
            <Text style={styles.stateTitle}>{t('pincodeUnavailableTitle')}</Text>
            <Text style={styles.stateText}>{t('pincodeUnavailableSub')}</Text>
            <View style={styles.stateActionsRow}>
              <Pressable
                onPress={onChangeLocation || (() => router.push('/location/select'))}
              >
                <View style={styles.retryButton}>
                  <Text style={styles.retryText}>{t('changeLocation')}</Text>
                </View>
              </Pressable>
              {onRetry ? (
                <Pressable onPress={onRetry}>
                  <View style={styles.secondaryButton}>
                    <Text style={styles.secondaryButtonText}>{t('retry')}</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : orderedServices.length === 0 ? (
          <View style={styles.stateBox}>
            <Ionicons name="briefcase-outline" size={28} color={SECONDARY_GREY} />
            <Text style={styles.stateTitle}>{t('noServicesFound')}</Text>
            <Text style={styles.stateText}>{t('servicesSubtitle')}</Text>
            {onRetry ? (
              <Pressable onPress={onRetry}>
                <View style={styles.retryButton}>
                  <Text style={styles.retryText}>{t('retry')}</Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={styles.gridContainer}>
            {rows.map((row, rowIndex) => (
              <View key={`row-${rowIndex}`} style={styles.gridRow}>
                {row.map((svc) => (
                  <ServiceGridCard
                    key={svc.serviceId}
                    service={svc}
                    cardWidth={cardWidth}
                    inCart={isServiceSelected(svc.serviceId)}
                    fontScale={fontScale}
                    onPress={handlePress}
                    onToggleCart={handleToggleCart}
                  />
                ))}
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: HORIZONTAL_PADDING,
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: FONT.extraBold,
    fontSize: 17.5,
    color: TEXT_DARK,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  viewAllButton: {
    minHeight: 32,
    justifyContent: 'center',
    paddingLeft: 8,
  },
  viewAllText: {
    fontFamily: FONT.bold,
    fontSize: 13.5,
    color: PRIMARY_BLUE,
  },
  gridOuter: {
    paddingHorizontal: HORIZONTAL_PADDING,
  },
  gridContainer: {
    gap: ROW_GAP,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    gap: COLUMN_GAP,
  },
  card: {
    backgroundColor: CARD_WHITE,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    flexGrow: 0,
    flexShrink: 0,
  },
  cardSelected: {
    borderColor: PRIMARY_BLUE,
    borderWidth: 1.5,
  },
  cardInner: {
    flex: 1,
    padding: 8,
    justifyContent: 'space-between',
  },
  cardInnerCompact: {
    padding: 6.5,
  },
  cardMainTap: {
    width: '100%',
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: IMAGE_PLACEHOLDER_BG,
    marginBottom: 7,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  iconFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  titleWrapper: {
    width: '100%',
    justifyContent: 'flex-start',
  },
  serviceName: {
    fontFamily: FONT.semiBold,
    fontSize: 13,
    color: TEXT_DARK,
    lineHeight: 17,
    width: '100%',
  },
  serviceNameCompact: {
    fontSize: 11.8,
    lineHeight: 16,
    letterSpacing: -0.2,
  },
  bottomActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    height: 30,
  },
  priceTapArea: {
    flex: 1,
    minWidth: 0,
    marginRight: 4,
    justifyContent: 'center',
  },
  priceCurrent: {
    fontFamily: FONT.bold,
    fontSize: 14.5,
    color: TEXT_DARK,
  },
  priceCurrentCompact: {
    fontSize: 13,
    letterSpacing: -0.2,
  },
  priceUnit: {
    fontFamily: FONT.medium,
    fontSize: 10.5,
    color: SECONDARY_GREY,
  },
  plusCircle: {
    backgroundColor: PRIMARY_BLUE,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  plusCircleActive: {
    backgroundColor: SELECTED_GREEN,
  },
  skeletonCard: {
    padding: 8,
    gap: 6,
  },
  skeletonImage: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 11,
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  skeletonTitleLine: {
    width: '90%',
    height: 12,
    borderRadius: 5,
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  skeletonTitleLineShort: {
    width: '60%',
    height: 12,
    borderRadius: 5,
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  skeletonBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  skeletonPrice: {
    width: '42%',
    height: 15,
    borderRadius: 5,
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  skeletonBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: IMAGE_PLACEHOLDER_BG,
  },
  stateBox: {
    backgroundColor: CARD_WHITE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 8,
  },
  errorTitle: {
    fontFamily: FONT.bold,
    fontSize: 14,
    color: '#B91C1C',
    textAlign: 'center',
  },
  stateTitle: {
    fontFamily: FONT.bold,
    fontSize: 14,
    color: TEXT_DARK,
    textAlign: 'center',
  },
  stateText: {
    fontFamily: FONT.regular,
    fontSize: 12.5,
    color: SECONDARY_GREY,
    textAlign: 'center',
    lineHeight: 18,
  },
  stateActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  retryButton: {
    marginTop: 4,
    backgroundColor: PRIMARY_BLUE,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryText: {
    fontFamily: FONT.bold,
    fontSize: 12.5,
    color: CARD_WHITE,
  },
  secondaryButton: {
    marginTop: 4,
    backgroundColor: '#EEF4FF',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  secondaryButtonText: {
    fontFamily: FONT.bold,
    fontSize: 12.5,
    color: PRIMARY_BLUE,
  },
});
