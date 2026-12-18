import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BookableService } from '../../src/api/client';
import { CartSummaryBar } from '../../src/components/common/CartSummaryBar';
import { getHeaderTopPadding, getScrollBottomPadding } from '../../src/constants/layout';
import { useCart } from '../../src/context/CartContext';
import { useServices } from '../../src/hooks/useServices';
import { useUserLocation } from '../../src/hooks/useUserLocation';
import { useLanguage } from '../../src/i18n';

const BLUE = '#0759E8';
const NAVY = '#101D38';
const PAD = 14;
const GAP = 10;

function ServiceImage({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.photo}>
      {uri && !failed ? (
        <Image source={{ uri }} contentFit="cover" style={StyleSheet.absoluteFill}
          transition={120} onError={() => setFailed(true)} />
      ) : <Ionicons name="construct-outline" size={26} color={BLUE} />}
    </View>
  );
}

export default function AllServicesScreen() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const columns = width < 360 || fontScale > 1.15 ? 2 : 3;
  const cardWidth = Math.floor((width - PAD * 2 - GAP * (columns - 1)) / columns);
  const { language, toggleLanguage, t } = useLanguage();
  const te = language === 'te';
  const { cart, addServiceToCart, removeServiceFromCart, isServiceSelected } = useCart();
  const location = useUserLocation();
  const pin = String(cart.selectedAddress?.pincode || location.address?.pincode || '').trim();
  const valid = /^\d{6}$/.test(pin);
  const { data, isLoading, isError, isRefetching, refetch } = useServices(pin, valid);
  const choose = te ? 'చిరునామా ఎంచుకోండి' : 'Choose address';
  const failure = te ? 'సేవలను లోడ్ చేయలేకపోయాం' : 'Couldn’t load services';
  const open = (item: BookableService) => router.push({
    pathname: '/service/[id]',
    params: { id: item.serviceId, name: item.name, image: item.imageUrl || undefined },
  });

  return (
    <View style={styles.page} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <StatusBar style="dark" />
      <View style={[styles.header, { paddingTop: getHeaderTopPadding(insets.top, 10) }]}>
        <Text style={styles.heading}>{t('allServices')}</Text>
        <Pressable accessibilityRole="button" onPress={() => void toggleLanguage()}
          accessibilityLabel={te ? 'Switch to English' : 'తెలుగుకు మార్చండి'} style={styles.action}>
          <Text style={styles.link}>{te ? 'English' : 'తెలుగు'}</Text>
        </Pressable>
      </View>
      {valid && (isLoading || cardWidth <= 0) ? (
        <ActivityIndicator style={styles.center} color={BLUE} accessibilityLabel={t('loadingServices')} />
      ) : !valid || isError || !data?.length ? (
        <View style={styles.center}>
          <Text style={styles.title}>{!valid ? choose : isError ? failure : t('noServicesFound')}</Text>
          <Pressable accessibilityRole="button" style={styles.action}
            onPress={() => valid && isError ? void refetch() : router.push('/location/select')}>
            <Text style={styles.link}>{valid && isError ? t('retry') : valid ? choose : te ? 'స్థానం ఎంచుకోండి' : 'Select location'}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          key={columns}
          data={data}
          numColumns={columns}
          keyExtractor={item => item.serviceId}
          columnWrapperStyle={{ gap: GAP, alignItems: 'stretch' }}
          contentContainerStyle={{ padding: PAD, gap: 14,
            paddingBottom: getScrollBottomPadding(insets.bottom) + (cart.items.length ? 78 : 0) }}
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} colors={[BLUE]} />}
          renderItem={({ item }) => {
            const selected = isServiceSelected(item.serviceId);
            const hourly = item.pricingType === 'HOURLY';
            const from = item.pricingType === 'STARTING_FROM';
            const amount = Number(hourly ? item.hourlyPrice ?? item.basePrice :
              from ? item.startingPrice ?? item.basePrice : item.basePrice);
            const priced = Number.isFinite(amount) && amount > 0;
            const price = priced ? (from ? t('startingFrom') + ' ' : '') +
              '₹' + amount.toLocaleString('en-IN', { maximumFractionDigits: 2, useGrouping: false }) +
              (hourly ? ' ' + t('perHour') : '') : t('serviceDetails');
            const minutes = Number(item.minDurationMinutes ?? item.defaultDurationMinutes ?? item.estimatedMinutes);
            const options = !priced || item.basePrice == null || !minutes || item.pricingType !== 'FIXED' ||
              item.requireConfirmedQuote || Number(item.maxDurationMinutes) > minutes;
            const label = selected ? (te ? 'కార్ట్ నుండి తీసివేయండి' : 'Remove from cart') :
              options ? t('serviceDetails') : t('addToCart');
            return (
              <View style={[styles.card, { width: cardWidth }]}>
                <Pressable accessibilityRole="button" onPress={() => open(item)}
                  style={({ pressed }) => ({ flexGrow: 1, opacity: pressed ? 0.75 : 1 })}>
                  <ServiceImage key={item.imageUrl} uri={item.imageUrl} />
                  <Text numberOfLines={fontScale > 1.15 ? undefined : 2}
                    style={[styles.title, { marginTop: 8, minHeight: 36 * fontScale }]}>{item.name}</Text>
                  <Text style={styles.meta}>{minutes > 0 ? minutes + ' ' + t('mins') : ''}</Text>
                </Pressable>
                <View style={styles.footer}>
                  <Text style={styles.price}>{price}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + item.name}
                    style={styles.target} onPress={() => {
                      if (selected) removeServiceFromCart(item.serviceId);
                      else if (options) open(item);
                      else addServiceToCart(item);
                    }}>
                    {({ pressed }) => (
                      <View style={[styles.circle, { backgroundColor: selected ? NAVY : BLUE, opacity: pressed ? 0.7 : 1 }]}>
                        <Ionicons name={selected ? 'checkmark' : options ? 'chevron-forward' : 'add'} size={19} color="white" />
                      </View>
                    )}
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}
      <CartSummaryBar bottomOffset={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F6F8FC' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: PAD, paddingBottom: 10, backgroundColor: 'white' },
  heading: { flex: 1, fontSize: 24, fontWeight: '700', color: NAVY },
  action: { borderRadius: 16, minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, backgroundColor: '#EAF2FF' },
  link: { color: BLUE, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  card: { padding: 7, paddingBottom: 2, borderRadius: 16, borderWidth: 1, borderColor: '#E4EBF5', backgroundColor: 'white' },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 11, overflow: 'hidden', backgroundColor: '#EAF2FF', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: NAVY },
  meta: { fontSize: 12, lineHeight: 18, color: '#53627A' },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  price: { fontWeight: '700', fontSize: 14, color: NAVY, maxWidth: '100%' },
  target: { width: 44, height: 44, marginRight: -6, marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' },
  circle: { width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
});
