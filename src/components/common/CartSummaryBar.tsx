import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';

const PRIMARY_BLUE = '#075EE7';
const PAGE_BG = '#FAFBFD';
const FONT = Typography.fontFamily;

export interface CartSummaryBarProps {
  bottomOffset?: number;
  docked?: boolean;
}

export function CartSummaryBar({
  bottomOffset = 12,
  docked = false,
}: CartSummaryBarProps) {
  const { cart } = useCart();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  if (cart.items.length === 0) {
    return null;
  }

  const selectedCount = cart.items.reduce(
    (sum, item) => sum + Math.max(1, Number(item.quantity) || 1),
    0
  );
  const primaryServiceId =
    cart.selectedService?.serviceId || cart.items[0]?.serviceId;
  const label = selectedCount === 1 ? t('serviceInCart') : t('servicesInCart');
  const isCompact = width < 350;

  const handleContinue = () => {
    router.push({
      pathname: '/booking/date-time',
      params: {
        ...(primaryServiceId ? { serviceId: primaryServiceId } : {}),
        bookingType: cart.bookingType || 'INSTANT',
      },
    });
  };

  return (
    <View
      testID="cart-summary-bar"
      style={
        docked
          ? styles.dockedWrapper
          : [
              styles.floatingWrapper,
              {
                bottom: Math.max(
                  bottomOffset,
                  insets.bottom > 0 ? bottomOffset : 12
                ),
              },
            ]
      }
    >
      <Pressable
        testID="cart-summary-cta"
        onPress={handleContinue}
        accessibilityRole="button"
        accessibilityLabel={`${selectedCount} ${label}, ₹${Math.round(cart.total)}, ${t('viewCart')}`}
      >
        <View
          style={[
            styles.bar,
            isCompact && styles.barCompact,
          ]}
        >
          <View style={[styles.bagIconWrap, isCompact && styles.bagIconWrapCompact]}>
            <Ionicons name="bag-handle-outline" size={20} color="#FFFFFF" />
          </View>

          <View style={styles.summaryCol}>
            <Text style={styles.countText} numberOfLines={1}>
              {selectedCount} {label}
            </Text>
            <Text
              style={[styles.totalText, isCompact && styles.totalTextCompact]}
              numberOfLines={1}
            >
              ₹{Math.round(cart.total).toLocaleString('en-IN')}
            </Text>
          </View>

          <View style={[styles.ctaPill, isCompact && styles.ctaPillCompact]}>
            <Text style={[styles.ctaText, isCompact && styles.ctaTextCompact]} numberOfLines={1}>
              {t('viewCart')}
            </Text>
            <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dockedWrapper: {
    backgroundColor: PAGE_BG,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F8',
  },
  floatingWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 50,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PRIMARY_BLUE,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  barCompact: {
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 9,
  },
  barPressed: {
    opacity: 0.93,
  },
  bagIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bagIconWrapCompact: {
    width: 34,
    height: 34,
    borderRadius: 10,
  },
  summaryCol: {
    flex: 1,
    minWidth: 0,
  },
  countText: {
    fontFamily: FONT.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  totalText: {
    fontFamily: FONT.extraBold,
    fontSize: 17,
    color: '#FFFFFF',
    letterSpacing: -0.2,
    marginTop: 1,
  },
  totalTextCompact: {
    fontSize: 15.5,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    flexShrink: 0,
  },
  ctaPillCompact: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 4,
  },
  ctaText: {
    fontFamily: FONT.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  ctaTextCompact: {
    fontSize: 12.5,
  },
});
