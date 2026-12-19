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
import { ExploreServicesGrid } from './ExploreServicesGrid';
import { HomeRecentBookings } from './HomeRecentBookings';
import { CartSummaryBar } from '../common/CartSummaryBar';
import { useServices, useFeaturedServices } from '../../hooks/useServices';
import { useMyBookings } from '../../hooks/useMyBookings';
import { useCart } from '../../context/CartContext';
import { useUserLocation } from '../../hooks/useUserLocation';
import { queryClient } from '../../query/queryClient';
import { queryKeys } from '../../query/queryKeys';
import { getScrollBottomPadding } from '../../constants/layout';
import { BookableService } from '../../api/client';

const PRIMARY_BLUE = '#155EEF';

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { cart } = useCart();
  const userLoc = useUserLocation();
  const activePincode = (cart.selectedAddress?.pincode || userLoc.address?.pincode || '').replace(/\D/g, '');
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const {
    data: services = [],
    isLoading: isServicesLoading,
    isError: isServicesError,
    refetch: refetchServices,
  } = useServices(activePincode);

  const { data: featuredServices = [] } = useFeaturedServices();
  const { data: bookings = [] } = useMyBookings();

  const effectiveFeatured = useMemo(() => {
    if (featuredServices.length > 0) return featuredServices;
    return services.filter((s) => s.isFeatured);
  }, [featuredServices, services]);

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

  const { checkAddressServiceability } = userLoc;
  const locationPin = userLoc.address?.pincode;
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const refreshes = [
        ['services'], queryKeys.categories(), ['myBookings'], queryKeys.banners(), queryKeys.coupons(),
      ].map(queryKey => queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false }));
      if (locationPin) refreshes.push(checkAddressServiceability(locationPin).then(() => undefined));
      await Promise.all(refreshes);
    } finally {
      setRefreshing(false);
    }
  }, [locationPin, checkAddressServiceability]);

  const handleLocationPress = () => {
    router.push('/location/select');
  };

  const handleNotificationPress = () => {
    router.push('/(tabs)/notifications');
  };

  const handleInstantBookPress = () => {
    if (cart.selectedService?.serviceId) {
      router.push({
        pathname: '/booking/date-time',
        params: {
          bookingType: 'INSTANT',
          serviceId: cart.selectedService.serviceId,
        },
      });
    } else {
      router.push({
        pathname: '/(tabs)/categories',
        params: { bookingType: 'INSTANT' },
      });
    }
  };

  const handleSchedulePress = () => {
    if (cart.selectedService?.serviceId) {
      router.push({
        pathname: '/booking/date-time',
        params: {
          bookingType: 'SCHEDULED',
          serviceId: cart.selectedService.serviceId,
        },
      });
    } else {
      router.push({
        pathname: '/(tabs)/categories',
        params: { bookingType: 'SCHEDULED' },
      });
    }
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

  const handleViewAllPress = () => {
    router.push('/(tabs)/categories');
  };

  const bottomScrollPadding = getScrollBottomPadding(insets.bottom);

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
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottomScrollPadding + (cart.items.length > 0 ? 78 : 0) },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
          onInstantBookPress={handleInstantBookPress}
          onSchedulePress={handleSchedulePress}
          unreadCount={ongoingBookingsCount}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        <HomeRecentBookings />

        <ExploreServicesGrid
          services={services}
          featuredServices={effectiveFeatured}
          searchQuery={searchQuery}
          isLoading={isServicesLoading}
          isError={isServicesError}
          onRetry={refetchServices}
          onSelectService={handleSelectService}
          onViewAllPress={handleViewAllPress}
          onClearSearch={() => setSearchQuery('')}
        />
      </ScrollView>

      <CartSummaryBar bottomOffset={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
    paddingBottom: 24,
  },
});
