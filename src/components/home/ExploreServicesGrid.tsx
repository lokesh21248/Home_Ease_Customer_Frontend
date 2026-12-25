import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import type { BookableService } from '../../api/client';
import { Typography } from '../../constants/theme';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Appear, Tap } from '../common/Tap';
import { quickAddMinutes, rupees } from './homeCatalog';

export interface ExploreServicesGridProps {
  services: BookableService[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onSelectService: (service: BookableService) => void;
  onViewAllPress: () => void;
  onChooseAddress: () => void;
}

function ServiceCard({ service, width, onDetails }: {
  service: BookableService; width: number; onDetails: () => void;
}) {
  const { t } = useLanguage();
  const { cart, addServiceToCart, removeServiceFromCart } = useCart();
  const reduced = useReducedMotion();
  const [failedUri, setFailedUri] = useState('');
  const selected = cart.items.some(item => item.serviceId === service.serviceId);
  const compact = width < 105;
  const hourly = service.pricingType === 'HOURLY';
  const from = service.pricingType === 'STARTING_FROM';
  const amount = Number(hourly ? service.hourlyPrice ?? service.basePrice :
    from ? service.startingPrice ?? service.basePrice : service.basePrice);
  const price = !Number.isFinite(amount) || amount <= 0 ? t('priceDetails') :
    (from ? t('startingFrom') + ' ' : '') + rupees(amount) + (hourly ? ' ' + t('perHour') : '');
  const minutes = quickAddMinutes(service);
  const action = selected ? t('removeService') : minutes ? t('addToCart') : t('serviceDetails');
  const toggle = () => {
    if (selected) return removeServiceFromCart(service.serviceId);
    if (!minutes) return onDetails();
    const scheduledOnly = service.instantBookingEnabled === false ||
      (service.bookingTypes?.length && !service.bookingTypes.includes('INSTANT'));
    addServiceToCart(service, {
      requestedDurationMinutes: minutes,
      estimatedMinutes: minutes,
      bookingType: !cart.items.length && scheduledOnly ? 'SCHEDULED' : undefined,
    });
  };

  return (
    <View style={[styles.card, { width }, selected && styles.selected]}>
      <Tap scale={0.98} style={styles.details} onPress={onDetails} accessibilityLabel={service.name + ', ' + price}>
        <View style={styles.photo}>
          {service.imageUrl && service.imageUrl !== failedUri ? (
            <Image source={{ uri: service.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover"
              contentPosition="center" cachePolicy="memory-disk" transition={reduced ? 0 : 155}
              onError={() => setFailedUri(service.imageUrl)} />
          ) : <Ionicons name="construct-outline" size={26} color={BLUE} />}
        </View>
        <Text style={[styles.name, compact && styles.smallName]} numberOfLines={2}>{service.name}</Text>
      </Tap>
      <View style={styles.footer}>
        <Text style={[styles.price, compact && styles.smallPrice]} adjustsFontSizeToFit minimumFontScale={0.78}
          numberOfLines={2}>{price}</Text>
        <Tap scale={0.87} hitSlop={5} style={styles.touch} onPress={toggle}
          accessibilityLabel={action + ', ' + service.name} accessibilityState={{ selected }}>
          <Appear key={String(selected)} style={[styles.circle, selected && styles.checked, compact && styles.smallCircle]}>
            <Ionicons name={selected ? 'checkmark' : minutes ? 'add' : 'chevron-forward'} size={compact ? 18 : 21} color="white" />
          </Appear>
        </Tap>
      </View>
    </View>
  );
}

export function ExploreServicesGrid({ services, isLoading, isError, onRetry, onSelectService,
  onViewAllPress, onChooseAddress }: ExploreServicesGridProps) {
  const { width, fontScale, height } = useWindowDimensions();
  const { t } = useLanguage();
  const columns = width / fontScale < 300 ? 2 : 3;
  const cardWidth = Math.floor((width - GRID_PADDING * 2 - (columns - 1) * GRID_GAP) / columns);

  return (
    <View style={[styles.container, height < 750 && { marginTop: 2 }]}>
      <View style={[styles.heading, height < 750 && { marginBottom: 1 }]}>
        <View style={styles.accent} />
        <Text accessibilityRole="header" style={styles.title}>{t('exploreServices')}</Text>
        <Tap onPress={onViewAllPress} style={styles.link} accessibilityLabel={t('viewAll')}>
          <Text style={styles.linkText}>{t('viewAll')}</Text>
          <Ionicons name="arrow-forward" size={16} color={BLUE} />
        </Tap>
      </View>
      {services.length ? (
        <View style={styles.grid}>
          {services.map(service => (
            <ServiceCard key={service.serviceId} service={service} width={cardWidth}
              onDetails={() => onSelectService(service)} />
          ))}
        </View>
      ) : isLoading ? (
        <View style={styles.state}><ActivityIndicator color={BLUE} accessibilityLabel={t('loadingServices')} /></View>
      ) : (
        <View style={styles.state}>
          <Ionicons name={isError ? 'cloud-offline-outline' : 'location-outline'} size={28} color={BLUE} />
          <Text style={styles.message}>{t(isError ? 'servicesError' : 'noServicesFound')}</Text>
          <Tap style={styles.retry} onPress={isError ? onRetry : onChooseAddress}>
            <Text style={styles.retryText}>{t(isError ? 'retry' : 'chooseAddress')}</Text>
          </Tap>
        </View>
      )}
    </View>
  );
}

const GRID_PADDING = 12;
const GRID_GAP = 6;
const BLUE = '#075EE7';
const NAVY = '#0C1734';
const font = Typography.fontFamily;
const styles = StyleSheet.create({
  container: { marginTop: 13, paddingHorizontal: GRID_PADDING },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 7, marginHorizontal: 4 },
  accent: { width: 4, borderRadius: 3, height: 19, backgroundColor: '#155EEF' },
  title: { flex: 1, fontFamily: font.extraBold, color: NAVY, fontSize: 19, letterSpacing: -0.3 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, maxWidth: '40%' },
  linkText: { fontSize: 14, flexShrink: 1, fontFamily: font.bold, color: BLUE },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GRID_GAP, rowGap: 8 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E4E8EF',
    padding: 5, elevation: 3, shadowColor: '#162445', shadowOpacity: 0.11, shadowRadius: 4, shadowOffset: { width: 0, height: 3 } },
  selected: { borderColor: BLUE, shadowColor: BLUE, shadowOpacity: 0.15 },
  details: { flexGrow: 1 },
  photo: { width: '100%', aspectRatio: 0.96, borderRadius: 11, overflow: 'hidden',
    backgroundColor: '#EBF3FC', alignItems: 'center', justifyContent: 'center' },
  name: { marginTop: 6, paddingHorizontal: 3, minHeight: 35, color: NAVY, fontFamily: font.bold, fontSize: 14.5,
    lineHeight: 17.5, letterSpacing: -0.2 },
  smallName: { fontSize: 12.5, lineHeight: 16, minHeight: 32, paddingHorizontal: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 2, paddingLeft: 3 },
  price: { flex: 1, fontFamily: font.extraBold, color: NAVY, fontSize: 15.5, letterSpacing: -0.3 },
  smallPrice: { fontSize: 13 },
  touch: { alignItems: 'center', justifyContent: 'center', minHeight: 38, minWidth: 34 },
  circle: { borderRadius: 18, width: 32, height: 32, backgroundColor: BLUE, alignItems: 'center', justifyContent: 'center' },
  smallCircle: { width: 28, height: 28 },
  checked: { backgroundColor: '#119844' },
  state: { alignItems: 'center', paddingVertical: 26, gap: 12 },
  message: { color: '#526079', textAlign: 'center', fontFamily: font.medium, fontSize: 15 },
  retry: { paddingHorizontal: 18, minHeight: 46, backgroundColor: BLUE, borderRadius: 14, justifyContent: 'center' },
  retryText: { color: 'white', fontFamily: font.bold, fontSize: 15 },
});
