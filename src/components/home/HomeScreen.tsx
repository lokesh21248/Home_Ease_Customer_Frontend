import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeHeroSection } from './HomeHeroSection';
import { HomeOffersSection } from './HomeOffersSection';
import { ExploreServicesGrid } from './ExploreServicesGrid';
import { HomeRecentBookings } from './HomeRecentBookings';
import { PromoBanner } from './PromoBanner';
import { CartSummaryBar } from '../common/CartSummaryBar';
import { useServices } from '../../hooks/useServices';
import { useBanners } from '../../hooks/useBanners';
import { useMyBookings } from '../../hooks/useMyBookings';
import { useCart } from '../../context/CartContext';
import { useUserLocation } from '../../hooks/useUserLocation';
import { queryClient } from '../../query/queryClient';
import { queryKeys } from '../../query/queryKeys';
import { bannerService, previewServices } from './homeCatalog';
import type { BookableService } from '../../api/client';

const BLUE = '#075EE7';

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const position = useRef({ y: 0, height: 0, gridEnd: 0 });
  const { cart } = useCart();
  const { address, checkAddressServiceability } = useUserLocation();
  const activePincode = (cart.selectedAddress?.pincode || address?.pincode || '').replace(/\D/g, '');
  const [refreshing, setRefreshing] = useState(false);
  const { data: services = [], isLoading, isError, refetch } = useServices(activePincode);
  const { data: banners, dataUpdatedAt: bannerVersion } = useBanners();
  const { data: bookings = [], isEnabled: bookingsEnabled, refetch: refetchBookings } = useMyBookings();

  const preview = useMemo(() => {
    const featured = services.filter((s) => s.isFeatured);
    return previewServices(services, featured, 3);
  }, [services]);
  const activeCount = bookings.filter(b =>
    ['SEARCHING', 'ACCEPTED', 'ON_THE_WAY', 'ARRIVED', 'IN_PROGRESS'].includes(b.status)
  ).length;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const queries = [queryKeys.services(activePincode.length === 6 ? activePincode : undefined),
        queryKeys.banners(), queryKeys.coupons()];
      const refreshes = queries.map(queryKey => queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false }));
      if (bookingsEnabled) refreshes.push(refetchBookings().then(() => undefined));
      if (activePincode.length === 6) refreshes.push(checkAddressServiceability(activePincode).then(() => undefined));
      await Promise.all(refreshes);
    } finally {
      setRefreshing(false);
    }
  }, [activePincode, checkAddressServiceability, bookingsEnabled, refetchBookings]);

  const openService = (service: BookableService) => router.push({
    pathname: '/service/[id]',
    params: { id: service.serviceId, name: service.name, image: service.imageUrl || undefined },
  });
  const viewAll = () => router.push('/(tabs)/categories');
  const chooseAddress = () => router.push({ pathname: '/location/select', params: { mode: 'map' } });

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View style={{ height: insets.top, backgroundColor: BLUE }} />
      <ScrollView ref={scroll} style={{ flex: 1 }} showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={event => { position.current.y = event.nativeEvent.contentOffset.y; }}
        onLayout={event => {
          const height = event.nativeEvent.layout.height;
          const pos = position.current;
          // Keep a tapped plus in view when the cart first takes up space on a short phone.
          const remaining = pos.gridEnd - pos.y;
          if (cart.items.length && remaining <= pos.height + 24 && remaining > height && height < pos.height) {
            scroll.current?.scrollTo({ y: pos.gridEnd - height + 10, animated: !reduced });
          }
          pos.height = height;
        }}
        contentContainerStyle={{ paddingBottom: cart.items.length ? 12 : 22 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={BLUE} colors={[BLUE]} />}>
        <HomeHeroSection onLocationPress={chooseAddress} onNotificationPress={() => router.push('/(tabs)/notifications')}
          unreadCount={activeCount} />
        <PromoBanner key={bannerVersion} banners={banners} onPress={banner => {
          const target = bannerService(banner, services);
          if (target) openService(target);
          else viewAll();
        }} />
        <HomeOffersSection />
        <View onLayout={event => {
          const { y, height } = event.nativeEvent.layout;
          position.current.gridEnd = y + height;
        }}>
          <ExploreServicesGrid services={preview} isLoading={isLoading} isError={isError} onRetry={refetch}
            onSelectService={openService} onViewAllPress={viewAll} onChooseAddress={chooseAddress} />
        </View>
        <HomeRecentBookings />
      </ScrollView>
      <CartSummaryBar bottomOffset={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FAFBFD' },
});
