import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Typography } from '../../constants/theme';
import { useCoupons } from '../../hooks/useCoupons';
import { useLanguage } from '../../i18n';
import { Coupon } from '../../api/client';

const PRIMARY_BLUE = '#075EE7';
const TEXT_DARK = '#0C1734';
const TEXT_MUTED = '#5B677D';
const CARD_BG = '#EFF6FF';
const CARD_BORDER = '#BFDBFE';
const DIVIDER_DASH = '#CFE2FF';
const CODE_PILL_BG = '#DCEAFE';
const COPIED_GREEN = '#16A34A';
const COPIED_BG = '#DCFCE7';
const HORIZONTAL_PADDING = 16;
const FONT = Typography.fontFamily;

function buildTicketPath(width: number, height: number, notchY: number): string {
  const s = 0.5;
  const r = 14;
  const nr = 6;
  const w = Math.max(40, width);
  const h = Math.max(60, height);
  const ny = Math.min(Math.max(r + nr + 4, notchY), h - r - nr - 4);

  return [
    `M ${s + r} ${s}`,
    `L ${w - s - r} ${s}`,
    `A ${r} ${r} 0 0 1 ${w - s} ${s + r}`,
    `L ${w - s} ${ny - nr}`,
    `A ${nr} ${nr} 0 0 0 ${w - s} ${ny + nr}`,
    `L ${w - s} ${h - s - r}`,
    `A ${r} ${r} 0 0 1 ${w - s - r} ${h - s}`,
    `L ${s + r} ${h - s}`,
    `A ${r} ${r} 0 0 1 ${s} ${h - s - r}`,
    `L ${s} ${ny + nr}`,
    `A ${nr} ${nr} 0 0 0 ${s} ${ny - nr}`,
    `L ${s} ${s + r}`,
    `A ${r} ${r} 0 0 1 ${s + r} ${s}`,
    'Z',
  ].join(' ');
}

function CouponTicketCard({
  coupon,
  cardWidth,
  isCompact,
  fontScale,
  isCopied,
  onPressCard,
  onCopyCode,
}: {
  coupon: Coupon;
  cardWidth: number;
  isCompact: boolean;
  fontScale: number;
  isCopied: boolean;
  onPressCard: (c: Coupon) => void;
  onCopyCode: (code: string) => void;
}) {
  const { t } = useLanguage();
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) =>
      Math.abs(prev.width - width) > 0.5 || Math.abs(prev.height - height) > 0.5
        ? { width, height }
        : prev
    );
  }, []);

  const isPercent = coupon.discountType === 'PERCENTAGE';
  const title = isPercent
    ? `${Math.round(coupon.discountVal)}% Off`
    : `Flat ₹${Math.round(coupon.discountVal)} Off`;

  const description = coupon.minOrderValue
    ? `On orders above ₹${Math.round(coupon.minOrderValue)}`
    : coupon.maxDiscountAmount
    ? `Up to ₹${Math.round(coupon.maxDiscountAmount)} off`
    : t('validOnBooking');

  const bottomSectionHeight = 48;
  const notchY = size.height > 0 ? size.height - bottomSectionHeight : 72;
  const descMinHeight = Math.ceil((isCompact ? 30 : 32) * Math.max(1, fontScale));

  return (
    <View
      testID={`coupon-card-${coupon.code}`}
      onLayout={handleLayout}
      style={[
        styles.ticketOuter,
        { width: cardWidth },
        size.width === 0 && styles.ticketFallbackSurface,
      ]}
    >
      {size.width > 0 && size.height > 0 ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width={size.width} height={size.height}>
            <Path
              d={buildTicketPath(size.width, size.height, notchY)}
              fill={CARD_BG}
              stroke={CARD_BORDER}
              strokeWidth={1}
            />
            <Line
              x1={12}
              y1={notchY}
              x2={Math.max(14, size.width - 12)}
              y2={notchY}
              stroke={DIVIDER_DASH}
              strokeWidth={1}
              strokeDasharray="4,3"
            />
          </Svg>
        </View>
      ) : null}

      <Pressable
        onPress={() => onPressCard(coupon)}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${description}`}
      >
        <View
          style={[
            styles.offerBodyPressable,
            isCompact && styles.offerBodyCompact,
          ]}
        >
          <Text
            style={[styles.offerTitle, isCompact && styles.offerTitleCompact]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
          >
            {title}
          </Text>
          <View style={[styles.descBox, { minHeight: descMinHeight }]}>
            <Text
              style={[styles.offerDesc, isCompact && styles.offerDescCompact]}
              numberOfLines={2}
              ellipsizeMode="tail"
            >
              {description}
            </Text>
          </View>
        </View>
      </Pressable>

      <View style={[styles.bottomPillZone, isCompact && styles.bottomPillZoneCompact]}>
        <Pressable
          testID={`coupon-copy-${coupon.code}`}
          onPress={() => onCopyCode(coupon.code)}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`Copy promo code ${coupon.code}`}
        >
          <View
            style={[
              styles.codePill,
              isCopied && styles.codePillCopied,
            ]}
          >
            <Text
              style={[
                styles.codeText,
                isCompact && styles.codeTextCompact,
                isCopied && styles.codeTextCopied,
              ]}
              numberOfLines={1}
            >
              {isCopied ? t('copiedCode') : coupon.code}
            </Text>
            <Ionicons
              name={isCopied ? 'checkmark-circle' : 'copy-outline'}
              size={14}
              color={isCopied ? COPIED_GREEN : PRIMARY_BLUE}
            />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

export function HomeOffersSection() {
  const { width: screenWidth, fontScale } = useWindowDimensions();
  const { t } = useLanguage();
  const { data: coupons = [], isLoading, isError } = useCoupons();
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!isLoading && (isError || coupons.length === 0)) {
    return null;
  }

  const activeCoupons = coupons.filter((c) => c && c.isActive !== false && Boolean(c.code));

  if (!isLoading && activeCoupons.length === 0) {
    return null;
  }

  const handleOfferPress = (_coupon: Coupon) => {
    router.push('/(tabs)/categories');
  };

  const handleCopyCode = async (code: string) => {
    try {
      await Clipboard.setStringAsync(code);
    } catch {
      if (
        Platform.OS === 'web' &&
        typeof navigator !== 'undefined' &&
        navigator.clipboard?.writeText
      ) {
        try {
          await navigator.clipboard.writeText(code);
        } catch {
          // ignore web clipboard permission errors
        }
      }
    }

    if (Platform.OS !== 'web') {
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // ignore haptics errors
      }
    }

    setCopiedCode(code);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 2000);
  };

  const isCompact = screenWidth < 350;
  const cardGap = isCompact ? 8 : 10;
  const twoColCardWidth =
    Math.floor(((screenWidth - HORIZONTAL_PADDING * 2 - cardGap) * 100) / 2) / 100;
  const cardWidth =
    fontScale > 1.35 ? Math.max(156, twoColCardWidth) : Math.max(136, twoColCardWidth);
  const shouldScroll = activeCoupons.length > 2 || fontScale > 1.35;

  return (
    <View style={styles.container} testID="home-offers-section">
      <View style={styles.headerRow}>
        <Ionicons
          name="pricetag"
          size={17}
          color={PRIMARY_BLUE}
          style={styles.headerIcon}
        />
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {t('exclusiveOffersTitle')}
        </Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={PRIMARY_BLUE} />
          <Text style={styles.loadingText}>{t('checkingOffers')}</Text>
        </View>
      ) : (
        <ScrollView
          horizontal
          scrollEnabled={shouldScroll}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.scrollContent, { gap: cardGap }]}
        >
          {activeCoupons.map((coupon) => (
            <CouponTicketCard
              key={coupon.couponId || coupon.code}
              coupon={coupon}
              cardWidth={cardWidth}
              isCompact={isCompact}
              fontScale={fontScale}
              isCopied={copiedCode === coupon.code}
              onPressCard={handleOfferPress}
              onCopyCode={(code) => void handleCopyCode(code)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: HORIZONTAL_PADDING,
    marginBottom: 10,
  },
  headerIcon: {
    marginRight: 7,
  },
  sectionTitle: {
    fontFamily: FONT.extraBold,
    fontSize: 17.5,
    color: TEXT_DARK,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  loadingContainer: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontFamily: FONT.regular,
    fontSize: 13,
    color: TEXT_MUTED,
  },
  scrollContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    alignItems: 'stretch',
  },
  ticketOuter: {
    position: 'relative',
    justifyContent: 'space-between',
    flexShrink: 0,
  },
  ticketFallbackSurface: {
    backgroundColor: CARD_BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  offerBodyPressable: {
    paddingTop: 13,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  offerBodyCompact: {
    paddingTop: 11,
    paddingHorizontal: 11,
    paddingBottom: 8,
  },
  pressed: {
    opacity: 0.88,
  },
  offerTitle: {
    fontFamily: FONT.extraBold,
    fontSize: 16.5,
    color: TEXT_DARK,
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  offerTitleCompact: {
    fontSize: 15,
  },
  descBox: {
    justifyContent: 'flex-start',
  },
  offerDesc: {
    fontFamily: FONT.medium,
    fontSize: 12,
    lineHeight: 16,
    color: TEXT_MUTED,
  },
  offerDescCompact: {
    fontSize: 11,
    lineHeight: 15,
  },
  bottomPillZone: {
    height: 48,
    paddingHorizontal: 13,
    justifyContent: 'center',
  },
  bottomPillZoneCompact: {
    paddingHorizontal: 10,
  },
  codePill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: CODE_PILL_BG,
    borderRadius: 9,
    paddingHorizontal: 11,
    gap: 6,
  },
  codePillCopied: {
    backgroundColor: COPIED_BG,
  },
  codePillPressed: {
    opacity: 0.85,
  },
  codeText: {
    fontFamily: FONT.extraBold,
    fontSize: 12,
    color: PRIMARY_BLUE,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  codeTextCompact: {
    fontSize: 11,
    letterSpacing: 0.2,
  },
  codeTextCopied: {
    color: COPIED_GREEN,
  },
});
