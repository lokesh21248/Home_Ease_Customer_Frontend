/**
 * Booking Success Screen.
 * - INSTANT bookings show live tracking CTAs.
 * - SCHEDULED bookings show Booking Confirmed details with assigned worker name/phone
 *   and NEVER show live tracking UI or buttons.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ScrollView,
  Linking,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { bookingApi, Booking } from '../../src/api/client';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '../../src/constants/theme';

export default function BookingSuccessScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    bookingId?: string;
    bookingType?: string;
    bookingStatus?: string;
    scheduledAt?: string;
    scheduledDate?: string;
    timeSlot?: string;
    serviceName?: string;
    workerId?: string;
    workerName?: string;
    workerPhone?: string;
    address?: string;
  }>();

  const [fetchedBooking, setFetchedBooking] = useState<Booking | null>(null);
  const [hydrating, setHydrating] = useState(Boolean(params.bookingId && !params.bookingType));
  const scaleAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 60,
        friction: 6,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();
  }, [scaleAnim, fadeAnim]);

  useEffect(() => {
    if (!params.bookingId) return;
    // Hydrate real booking details if navigated via deep link or missing worker info
    if (!params.workerName || !params.bookingType) {
      bookingApi
        .getBookingById(params.bookingId)
        .then((data) => {
          if (data?.bookingId === params.bookingId) {
            setFetchedBooking(data);
          }
        })
        .catch(() => {})
        .finally(() => setHydrating(false));
    } else {
      setHydrating(false);
    }
  }, [params.bookingId, params.workerName, params.bookingType]);

  const effectiveType = String(
    fetchedBooking?.bookingType || params.bookingType || ''
  ).trim().toUpperCase();
  const isScheduled = effectiveType === 'SCHEDULED';
  const isInstant = !hydrating && effectiveType === 'INSTANT';
  const effectiveServiceName =
    fetchedBooking?.serviceName || params.serviceName || 'Home Service';
  const effectiveWorkerName = fetchedBooking?.workerName || params.workerName || '';
  const effectiveWorkerPhone = fetchedBooking?.workerPhone || params.workerPhone || '';
  const effectiveAddress =
    fetchedBooking?.customerAddress ||
    (fetchedBooking as any)?.recipientAddress ||
    params.address ||
    '';
  const effectiveScheduledAt = fetchedBooking?.scheduledAt || params.scheduledAt || '';
  const effectiveStatus = fetchedBooking?.status || params.bookingStatus || 'CONFIRMED';

  const formattedScheduledDate = (() => {
    if (params.scheduledDate) return params.scheduledDate;
    if (!effectiveScheduledAt) return '';
    try {
      return new Date(effectiveScheduledAt).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return effectiveScheduledAt;
    }
  })();

  const formattedScheduledTime = (() => {
    if (params.timeSlot) return params.timeSlot;
    if (!effectiveScheduledAt) return '';
    try {
      return new Date(effectiveScheduledAt).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  return (
    <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Success icon */}
        <View style={styles.topSection}>
          <Animated.View style={[styles.successCircleOuter, { transform: [{ scale: scaleAnim }] }]}>
            <LinearGradient colors={['#10B981', '#059669']} style={styles.successCircle}>
              <Text style={styles.checkMark}>✓</Text>
            </LinearGradient>
          </Animated.View>

          <Animated.View style={{ opacity: fadeAnim, alignItems: 'center', width: '100%' }}>
            <Text style={styles.confirmedTitle}>Booking Confirmed!</Text>
            <Text style={styles.confirmedSub}>Booking ID</Text>
            <Text style={styles.bookingId}>
              #{params.bookingId ? params.bookingId.substring(0, 8).toUpperCase() : ''}
            </Text>

            {isScheduled ? (
              <View style={styles.detailsCard}>
                <View style={styles.statusPill}>
                  <Ionicons name="calendar-outline" size={14} color={Colors.primary} />
                  <Text style={styles.statusPillText}>
                    Scheduled · {effectiveStatus}
                  </Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Service</Text>
                  <Text style={styles.detailValue}>{effectiveServiceName}</Text>
                </View>

                {formattedScheduledDate ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Scheduled Date</Text>
                    <Text style={styles.detailValue}>{formattedScheduledDate}</Text>
                  </View>
                ) : null}

                {formattedScheduledTime ? (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Scheduled Time</Text>
                    <Text style={styles.detailValue}>{formattedScheduledTime}</Text>
                  </View>
                ) : null}

                {effectiveWorkerName ? (
                  <View style={styles.workerBox}>
                    <View style={styles.workerAvatar}>
                      <Text style={styles.workerAvatarText}>
                        {effectiveWorkerName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.workerRoleLabel}>Assigned Partner</Text>
                      <Text style={styles.workerName}>{effectiveWorkerName}</Text>
                      {effectiveWorkerPhone ? (
                        <Text style={styles.workerPhone}>{effectiveWorkerPhone}</Text>
                      ) : null}
                    </View>
                    {effectiveWorkerPhone ? (
                      <TouchableOpacity
                        style={styles.callBtn}
                        onPress={() => Linking.openURL(`tel:${effectiveWorkerPhone}`)}
                        accessibilityRole="button"
                        accessibilityLabel="Call assigned partner"
                      >
                        <Ionicons name="call" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}

                {effectiveAddress ? (
                  <View style={[styles.detailRow, { marginTop: 10 }]}>
                    <Text style={styles.detailLabel}>Service Address</Text>
                    <Text style={styles.detailValue} numberOfLines={3}>
                      {effectiveAddress}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : formattedScheduledDate ? (
              <Text style={styles.scheduledText}>
                Your service professional will reach{'\n'}on {formattedScheduledDate}
                {formattedScheduledTime ? ` at ${formattedScheduledTime}` : ''}
              </Text>
            ) : null}
          </Animated.View>
        </View>
      </ScrollView>

      {/* Buttons */}
      <Animated.View style={[styles.bottomSection, { opacity: fadeAnim }]}>
        {!isInstant ? (
          <TouchableOpacity
            style={styles.trackBtn}
            onPress={() => router.replace('/(tabs)/bookings')}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['#2563EB', '#1D4ED8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.trackBtnGradient}
            >
              <Text style={styles.trackBtnText}>View My Bookings</Text>
            </LinearGradient>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity
              style={styles.trackBtn}
              onPress={() =>
                router.push({
                  pathname: '/booking/track/[id]',
                  params: { id: params.bookingId ?? '', bookingType: 'INSTANT' },
                })
              }
              activeOpacity={0.85}
            >
              <LinearGradient
                colors={['#2563EB', '#1D4ED8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.trackBtnGradient}
              >
                <Text style={styles.trackBtnText}>Track Service</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.detailsBtn}
              onPress={() =>
                router.push({
                  pathname: '/booking/track/[id]',
                  params: { id: params.bookingId ?? '', bookingType: 'INSTANT' },
                })
              }
              activeOpacity={0.8}
            >
              <Text style={styles.detailsBtnText}>View Details</Text>
            </TouchableOpacity>
          </>
        )}

        <TouchableOpacity
          style={styles.homeBtn}
          onPress={() => router.replace('/(tabs)')}
          activeOpacity={0.7}
        >
          <Text style={styles.homeBtnText}>Back to Home</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.lg,
  },
  topSection: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.lg,
  },
  successCircleOuter: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: Colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.lg,
  },
  successCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: {
    fontSize: 44,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  confirmedTitle: {
    fontFamily: Typography.fontFamily.extraBold,
    fontSize: Typography.fontSize['3xl'],
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  confirmedSub: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  bookingId: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.xl,
    color: Colors.primary,
    marginTop: 4,
  },
  scheduledText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    marginTop: Spacing.md,
  },
  detailsCard: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: Spacing.base,
    marginTop: Spacing.lg,
    gap: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 5,
    marginBottom: 4,
  },
  statusPillText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 12,
    color: Colors.primary,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  detailLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  workerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginTop: 4,
    gap: 12,
  },
  workerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workerAvatarText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 18,
    color: Colors.primary,
  },
  workerRoleLabel: {
    fontFamily: Typography.fontFamily.medium,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  workerName: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  workerPhone: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: 13,
    color: Colors.primary,
    marginTop: 1,
  },
  callBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomSection: {
    width: '100%',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.sm,
    gap: Spacing.md,
  },
  trackBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    ...Shadows.blue,
  },
  trackBtnGradient: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBtnText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.md,
    color: '#FFFFFF',
    letterSpacing: Typography.letterSpacing.wide,
  },
  detailsBtn: {
    height: 52,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primaryFade2,
  },
  detailsBtnText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.base,
    color: Colors.primary,
  },
  homeBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeBtnText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
  },
});
