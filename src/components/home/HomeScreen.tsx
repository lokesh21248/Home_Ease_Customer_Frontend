import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  ScrollView,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeHeroSection } from './HomeHeroSection';
import { HomeEasePassBanner } from './HomeEasePassBanner';
import { ExploreServicesGrid } from './ExploreServicesGrid';
import { PromoBanner } from './PromoBanner';
import { HomeOffersSection } from './HomeOffersSection';
import { HomeRecentBookings } from './HomeRecentBookings';
import { CartSummaryBar } from '../common/CartSummaryBar';
import { useServices, useFeaturedServices } from '../../hooks/useServices';
import { useBanners } from '../../hooks/useBanners';
import { useCoupons } from '../../hooks/useCoupons';
import { useMyBookings } from '../../hooks/useMyBookings';
import { useCart } from '../../context/CartContext';
import { useUserLocation } from '../../hooks/useUserLocation';
import { queryClient } from '../../query/queryClient';
import { queryKeys } from '../../query/queryKeys';
import { BookableService } from '../../api/client';

const PRIMARY_BLUE = '#075EE7';
const PAGE_BG = '#FAFBFD';

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { cart } = useCart();
  const userLoc = useUserLocation();
  const activePincode = (
    cart.selectedAddress?.pincode ||
    userLoc.address?.pincode ||
    ''
  ).replace(/\D/g, '');
  const [refreshing, setRefreshing] = useState(false);

  const {
    data: services = [],
    isLoading: isServicesLoading,
    isError: isServicesError,
    refetch: refetchServices,
  } = useServices(activePincode);

  const { data: featuredServices = [] } = useFeaturedServices();
  const { data: banners = [] } = useBanners();
  const { data: coupons = [] } = useCoupons();
  const { data: bookings = [] } = useMyBookings();

  const effectiveFeatured = useMemo(() => {
    if (featuredServices.length > 0) return featuredServices;
    return services.filter((s) => s.isFeatured);
  }, [featuredServices, services]);

  const activePassPromo = useMemo(() => {
    const passBanner = banners.find(
      (b) => b.isActive !== false && /pass/i.test(String(b.title || ''))
    );
    if (passBanner) {
      return {
        visible: true,
        targetId: passBanner.targetId,
        imageUrl: passBanner.imageUrl || undefined,
        headlinePrimary: 'Unlock Savings with',
        headlineHighlight: passBanner.title || 'HomeEase Pass',
      };
    }
    const passCoupon = coupons.find(
      (c) => c.isActive !== false && /pass/i.test(String(c.code || ''))
    );
    if (passCoupon) {
      return {
        visible: true,
        headlinePrimary: `Use ${passCoupon.code} for`,
        headlineHighlight: 'HomeEase Pass',
      };
    }
    return { visible: false };
  }, [banners, coupons]);

  const ongoingBookingsCount = useMemo(() => {
    return bookings.filter(
      (b) =>
        b.status === 'SEARCHING' ||
        b.status === 'ACCEPTED' ||
        b.status === 'ON_THE_WAY' ||
        b.status === 'ARRIVED' ||
        b.status === 'IN_PROGRESS'
    ).length;
  }, [bookings]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['services'] }),
      queryClient.invalidateQueries({ queryKey: queryKeys.banners() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.coupons() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.categories() }),
      queryClient.invalidateQueries({ queryKey: ['myBookings'] }),
    ]);
    setRefreshing(false);
  }, []);

  const handleLocationPress = () => {
    router.push('/location/select');
  };

  const handleNotificationPress = () => {
    router.push('/(tabs)/notifications');
  };

  const handleSelectService = (service: BookableService) => {
    router.push({
      pathname: '/service/[id]',
      params: {
        id: service.serviceId,
        name: service.name,
        image: service.imageUrl || undefined,
      },
    });
  };

  const handleBannerPress = (targetId?: string, title?: string) => {
    if (targetId && String(targetId).trim()) {
      router.push({
        pathname: '/service/[id]',
        params: { id: String(targetId).trim(), name: title },
      });
    } else {
      router.push('/(tabs)/categories');
    }
  };

  const activeBanners = useMemo(
    () =>
      Array.isArray(banners)
        ? banners.filter((b) => b && b.isActive !== false && Boolean(b.imageUrl))
        : [],
    [banners]
  );

  const handlePassPress = () => {
    handleBannerPress(activePassPromo.targetId, activePassPromo.headlineHighlight);
  };

  const handleViewAllPress = () => {
    router.push('/(tabs)/categories');
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <View
        style={[
          styles.statusBarShield,
          { height: insets.top, backgroundColor: PRIMARY_BLUE },
        ]}
      />

      <ScrollView
        testID="home-scroll-view"
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={PRIMARY_BLUE}
            colors={[PRIMARY_BLUE]}
          />
        }
      >
        <HomeHeroSection
          onLocationPress={handleLocationPress}
          onNotificationPress={handleNotificationPress}
          unreadCount={ongoingBookingsCount}
          hasBanners={activeBanners.length > 0}
        />

        {activeBanners.length > 0 ? (
          <PromoBanner banners={activeBanners} onPress={handleBannerPress} />
        ) : null}

        <HomeRecentBookings />

        <HomeEasePassBanner
          visible={activePassPromo.visible}
          headlinePrimary={activePassPromo.headlinePrimary}
          headlineHighlight={activePassPromo.headlineHighlight}
          imageUrl={activePassPromo.imageUrl}
          onPress={handlePassPress}
        />

        <HomeOffersSection />

        <ExploreServicesGrid
          services={services}
          featuredServices={effectiveFeatured}
          activePincode={activePincode}
          isLoading={isServicesLoading}
          isError={isServicesError}
          onRetry={refetchServices}
          onSelectService={handleSelectService}
          onViewAllPress={handleViewAllPress}
          onChangeLocation={handleLocationPress}
        />
      </ScrollView>

      <CartSummaryBar docked />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PAGE_BG,
  },
  statusBarShield: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 16,
  },
});
