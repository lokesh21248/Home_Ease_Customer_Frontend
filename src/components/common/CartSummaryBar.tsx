import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';
import { rupees } from '../home/homeCatalog';
import { Appear, Tap } from './Tap';

export function CartSummaryBar({ bottomOffset = 12 }: { bottomOffset?: number }) {
  const { cart, itemCount, removeServiceFromCart } = useCart();
  const { t } = useLanguage();
  const reduced = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!cart.items.length) setOpen(false); }, [cart.items.length]);
  if (!cart.items.length) return null;

  const primaryServiceId = cart.selectedService?.serviceId || cart.items[0].serviceId;
  const count = itemCount + ' ' + t(itemCount === 1 ? 'serviceInCart' : 'servicesInCart');
  const total = rupees(cart.total);
  const close = () => setOpen(false);
  const checkout = () => {
    close();
    router.push({ pathname: '/booking/date-time',
      params: { serviceId: primaryServiceId, bookingType: cart.bookingType || 'INSTANT' } });
  };

  return (
    <Appear style={[styles.wrapper, { marginBottom: bottomOffset }]}>
      <Tap scale={0.98} style={styles.bar} onPress={() => setOpen(true)}
        accessibilityLabel={[t('viewCart'), count, total].join(', ')}>
        {width / fontScale >= 310 && (
          <View style={styles.bag}><Ionicons name="bag-outline" size={25} color="white" /></View>
        )}
        <View style={styles.fill}>
          <Text style={styles.count} numberOfLines={2}>{count}</Text>
          <Text style={styles.total} accessibilityLiveRegion="polite">{total}</Text>
        </View>
        <View style={styles.link}>
          <Text style={styles.action}>{t('viewCart')}</Text>
          <Ionicons name="arrow-forward" size={18} color="white" />
        </View>
      </Tap>

      <Modal transparent visible={open} animationType={reduced ? 'none' : 'fade'} onRequestClose={close}>
        <View style={styles.overlay}>
          <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
          <SafeAreaView edges={['bottom']} accessibilityViewIsModal style={styles.sheet}>
            <Appear style={styles.head}>
              <Text style={styles.heading} accessibilityRole="header">{t('yourCart')}</Text>
              <Tap onPress={close} style={styles.icon} accessibilityLabel={t('closeCart')}>
                <Ionicons name="close" size={24} color={NAVY} />
              </Tap>
            </Appear>
            <ScrollView style={styles.items} showsVerticalScrollIndicator={false}>
              {cart.items.map((item, index) => {
                const extras = item.selectedAddons.reduce((sum, row) => sum + row.addon.price * row.quantity, 0);
                const minutes = item.requestedDurationMinutes ?? item.estimatedMinutes;
                return (
                  <View key={item.serviceId + '-' + index} style={styles.row}>
                    <View style={styles.fill}>
                      <Text style={styles.name}>{item.serviceName}</Text>
                      <Text style={styles.detail}>{item.quantity} × {minutes} {t('mins')}</Text>
                    </View>
                    <Text style={styles.name}>{rupees(item.unitPrice * item.quantity + extras)}</Text>
                    <Tap style={styles.icon} accessibilityLabel={t('removeService') + ', ' + item.serviceName}
                      onPress={() => removeServiceFromCart(item.serviceId)}>
                      <Ionicons name="trash-outline" size={19} color="#AC2D40" />
                    </Tap>
                  </View>
                );
              })}
            </ScrollView>
            {cart.discount > 0 && <Text style={styles.detail}>{t('discount')} −{rupees(cart.discount)}</Text>}
            <View style={styles.row}>
              <Text style={[styles.fill, styles.name]}>{t('estimatedTotal')}</Text>
              <Text style={styles.heading}>{total}</Text>
            </View>
            <Tap style={styles.checkout} accessibilityLabel={t('proceedToDateTime')} onPress={checkout}>
              <Text style={styles.action}>{t('proceedToDateTime')}</Text>
              <Ionicons name="arrow-forward" color="white" size={19} />
            </Tap>
          </SafeAreaView>
        </View>
      </Modal>
    </Appear>
  );
}

const NAVY = '#0C1734';
const font = Typography.fontFamily;
const styles = StyleSheet.create({
  wrapper: { marginHorizontal: 16, marginTop: 8 },
  bar: { backgroundColor: '#075EE7', borderRadius: 17, flexDirection: 'row', alignItems: 'center',
    minHeight: 56, paddingVertical: 8, paddingHorizontal: 16, gap: 12, shadowColor: '#103477',
    shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.22, shadowRadius: 8, elevation: 6 },
  bag: { borderRightWidth: 1, borderRightColor: '#FFFFFF77', paddingRight: 13, justifyContent: 'center', minHeight: 32 },
  fill: { flex: 1 },
  count: { color: '#FFFFFF', fontFamily: font.semiBold, fontSize: 12 },
  total: { color: 'white', fontSize: 17, fontFamily: font.bold },
  link: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '43%' },
  action: { color: 'white', fontFamily: font.bold, fontSize: 15, flexShrink: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9,23,57,0.43)' },
  sheet: { backgroundColor: '#FFFFFF', maxHeight: '85%', paddingHorizontal: 20,
    paddingTop: 14, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 10 },
  heading: { color: NAVY, fontSize: 21, fontFamily: font.bold, flexShrink: 1 },
  icon: { height: 44, width: 44, backgroundColor: '#F3F6FC', alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  items: { flexGrow: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: '#E4E9F4', paddingVertical: 14 },
  name: { color: NAVY, fontFamily: font.semiBold, fontSize: 16 },
  detail: { color: '#54627A', fontFamily: font.regular, fontSize: 13, marginTop: 3 },
  checkout: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, minHeight: 54, marginBottom: 14,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: '#075EE7' },
});
