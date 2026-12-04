import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';

const PRIMARY_BLUE = '#155EEF';

export function CartSummaryBar({ bottomOffset = 12 }: { bottomOffset?: number }) {
  const { cart, itemCount, clearCart } = useCart();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();

  if (cart.items.length === 0) {
    return null;
  }

  const primaryServiceId = cart.selectedService?.serviceId || cart.items[0]?.serviceId;
  const label = itemCount === 1 ? t('serviceInCart') : t('servicesInCart');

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
    <View style={[styles.wrapper, { bottom: Math.max(bottomOffset, insets.bottom > 0 ? bottomOffset : 12) }]}>
      <View style={styles.bar}>
        <Pressable
          style={styles.clearBtn}
          onPress={clearCart}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Clear cart"
        >
          <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
        </Pressable>

        <View style={styles.summaryCol}>
          <Text style={styles.countText} numberOfLines={1}>
            {itemCount} {label}
          </Text>
          <Text style={styles.totalText}>₹{Math.round(cart.total).toLocaleString('en-IN')}</Text>
        </View>

        <Pressable
          style={({ pressed }) => [styles.ctaBtn, pressed && { opacity: 0.9 }]}
          onPress={handleContinue}
          accessibilityRole="button"
          accessibilityLabel={t('proceedToDateTime')}
        >
          <Text style={styles.ctaText}>{t('viewCartCheckout')}</Text>
          <Ionicons name="arrow-forward" size={15} color={PRIMARY_BLUE} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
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
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 8,
  },
  clearBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCol: {
    flex: 1,
  },
  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.88)',
  },
  totalText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  ctaText: {
    fontSize: 13,
    fontWeight: '800',
    color: PRIMARY_BLUE,
  },
});
