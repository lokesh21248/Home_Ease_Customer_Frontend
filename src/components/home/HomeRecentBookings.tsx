import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useMyBookings } from '../../hooks/useMyBookings';
import { useLanguage } from '../../i18n';
import { Typography, Spacing, BorderRadius } from '../../constants/theme';
import { Booking } from '../../api/client';

const PRIMARY_BLUE = '#075EE7';
const TEXT_DARK = '#0C1734';
const TEXT_MUTED = '#5B677D';
const SUCCESS_GREEN = '#16A34A';

export function HomeRecentBookings() {
  const { data: bookings = [] } = useMyBookings();
  const { t } = useLanguage();

  if (!bookings || bookings.length === 0) {
    return null;
  }

  const recentList = bookings.slice(0, 3);

  const handleBookingPress = (booking: Booking) => {
    router.push(`/booking/track/${booking.bookingId}`);
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.sectionTitle}>{t('recentlyBookedTitle')}</Text>
        <TouchableOpacity
          activeOpacity={0.78}
          onPress={() => router.push('/(tabs)/bookings')}
          accessibilityRole="button"
          accessibilityLabel="View all bookings"
        >
          <Text style={styles.viewAllText}>{t('viewAll')} →</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {recentList.map((item) => {
          const isOngoing =
            item.status === 'SEARCHING' ||
            item.status === 'ACCEPTED' ||
            item.status === 'ON_THE_WAY' ||
            item.status === 'ARRIVED' ||
            item.status === 'IN_PROGRESS';

          return (
            <TouchableOpacity
              key={item.bookingId}
              activeOpacity={0.88}
              style={styles.card}
              onPress={() => handleBookingPress(item)}
              accessibilityRole="button"
              accessibilityLabel={`${item.serviceName}, Status: ${item.status}`}
            >
              <View style={styles.cardHeader}>
                <View style={styles.iconCircle}>
                  <Ionicons
                    name={isOngoing ? 'pulse-outline' : 'checkmark-done'}
                    size={16}
                    color={isOngoing ? PRIMARY_BLUE : SUCCESS_GREEN}
                  />
                </View>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: isOngoing
                        ? 'rgba(7, 94, 231, 0.10)'
                        : 'rgba(22, 163, 74, 0.12)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      { color: isOngoing ? PRIMARY_BLUE : SUCCESS_GREEN },
                    ]}
                  >
                    {isOngoing ? 'Active' : 'Completed'}
                  </Text>
                </View>
              </View>

              <Text style={styles.serviceName} numberOfLines={1} ellipsizeMode="tail">
                {item.serviceName}
              </Text>

              <Text style={styles.bookingId}>
                #{item.bookingId.substring(0, 8).toUpperCase()}
              </Text>

              <View style={styles.cardFooter}>
                <Text style={styles.priceText}>₹{item.totalAmount}</Text>
                <Text style={styles.actionText}>
                  {isOngoing ? 'Track Live →' : 'Rebook →'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: Typography.fontFamily.extraBold,
    fontSize: 17.5,
    color: TEXT_DARK,
    letterSpacing: -0.3,
  },
  viewAllText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 13.5,
    color: PRIMARY_BLUE,
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  card: {
    width: 216,
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: '#E6ECF5',
    padding: Spacing.md,
  },
  cardPressed: {
    opacity: 0.9,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F2F6FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPillText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 10,
  },
  serviceName: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: TEXT_DARK,
    marginBottom: 2,
  },
  bookingId: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: 11,
    color: TEXT_MUTED,
    marginBottom: 10,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  priceText: {
    fontFamily: Typography.fontFamily.extraBold,
    fontSize: 14,
    color: TEXT_DARK,
  },
  actionText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 12,
    color: PRIMARY_BLUE,
  },
});
