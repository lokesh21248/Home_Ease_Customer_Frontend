/**
 * OTP Verification Screen — Pronto-style "Verify OTP" screen.
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Pressable,
  Animated,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/context/AuthContext';
import { Colors, Typography, Spacing, BorderRadius, Shadows } from '../../src/constants/theme';
import { getHeaderTopPadding } from '../../src/constants/layout';
import {
  requestLocationPermission,
  getCurrentLocation,
  reverseGeocodeLocation,
  saveSelectedLocation,
} from '../../src/services/locationService';

const OTP_LENGTH = 6;
const RESEND_SECONDS = 30;

export default function OtpScreen() {
  const insets = useSafeAreaInsets();
  const { phone, returnTo, channel: rawChannel, otpId: initialId } = useLocalSearchParams<{ phone: string; returnTo?: string; channel?: string; otpId?: string }>();
  const channel = rawChannel === 'whatsapp' ? 'whatsapp' : 'sms';
  const [otpId, setOtpId] = useState(initialId || '');
  const resendSeconds = channel === 'whatsapp' ? 60 : RESEND_SECONDS;
  const resendInFlight = useRef(false);
  const { verifyOtp, sendOtp } = useAuth();

  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [loading, setLoading] = useState(false);
  // A ref closes the same-render race between auto-submit and Verify button.
  const verifyInFlightRef = useRef(false);
  const [error, setError] = useState('');
  const [resendTimer, setResendTimer] = useState(resendSeconds);
  const [resending, setResending] = useState(false);

  const inputRefs = useRef<(TextInputInstance | null)[]>([]);
  const shakeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const interval = setInterval(() => {
      setResendTimer((t) => (t > 0 ? t - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const shake = useCallback(() => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 12, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -12, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  }, [shakeAnim]);

  const handleChange = (text: string, index: number) => {
    const digit = text.replace(/\D/g, '').slice(-1);
    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
    setError('');
    if (digit && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
    // Never auto-submit when the final digit changes. Explicit confirmation
    // avoids repeated invalid requests while the customer corrects a code.
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async (code?: string) => {
    if (verifyInFlightRef.current || resendInFlight.current) return;
    const enteredCode = code ?? otp.join('');
    if (!/^\d{6}$/.test(enteredCode)) {
      setError('Enter the 6-digit verification code.');
      shake();
      return;
    }
    if (!phone || !/^\+91[6-9]\d{9}$/.test(phone)) {
      setError('Your phone number is missing or invalid. Go back and enter it again.');
      return;
    }
    verifyInFlightRef.current = true;
    setLoading(true);
    setError('');
    try {
      // The backend creates the customer account on first successful OTP
      // verification. No separate profile registration or demo login is needed.
      if (channel === 'whatsapp' && !otpId) throw new Error('Request a new WhatsApp code.');
      await verifyOtp(phone, enteredCode, channel, otpId);

      // Location is optional here; if unavailable the customer selects an
      // accurate doorstep address before submitting a booking.
      if (returnTo !== 'booking-summary') {
        try {
          const perm = await requestLocationPermission();
          if (perm.granted) {
            const coords = await getCurrentLocation();
            if (coords) {
              const rev = await reverseGeocodeLocation(coords);
              await saveSelectedLocation({ coordinates: coords, address: rev });
            }
          }
        } catch (locErr) {
          console.warn('[OtpScreen] Location detection unavailable:', locErr);
        }
      }
      router.replace(returnTo === 'booking-summary' ? '/booking/summary' : '/(tabs)');
    } catch (e: any) {
      const message = String(e?.message || 'Verification failed. Check the code and try again.');
      if (e?.status === 400 && /INVALID_OTP|invalid or has expired/i.test(message)) {
        setOtp(Array(OTP_LENGTH).fill(''));
        setError(`Code incorrect or expired. Enter the latest ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} code, or request a new one.`);
        inputRefs.current[0]?.focus();
      } else {
        setError(message);
      }
      shake();
    } finally {
      verifyInFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendTimer > 0 || resendInFlight.current || verifyInFlightRef.current || !phone) return;
    resendInFlight.current = true;
    setResending(true);
    try {
      const sent = await sendOtp(phone, channel);
      if (channel === 'whatsapp' && !sent?.otpId) throw new Error('Unable to start WhatsApp verification.');
      setOtpId(sent?.otpId || '');
      setOtp(Array(OTP_LENGTH).fill(''));
      setResendTimer(resendSeconds);
      setError('');
      inputRefs.current[0]?.focus();
    } catch (err: any) {
      setError(err?.message || 'Failed to resend OTP. Try again.');
    } finally {
      resendInFlight.current = false;
      setResending(false);
    }
  };

  const maskedPhone = phone ? phone : '';

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={[styles.header, { paddingTop: getHeaderTopPadding(insets.top, 14) }]}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backIcon}>‹</Text>
          </Pressable>
        </View>

        <View style={styles.content}>
          {/* Title */}
          <Text style={styles.title}>Verify OTP</Text>
          <Text style={styles.subtitle}>
            {`Requested a 6-digit ${channel === 'whatsapp' ? 'WhatsApp' : 'SMS'} code for\n`}
            <Text style={styles.phoneHighlight}>{maskedPhone}</Text>
          </Text>

          {/* OTP boxes */}
          <Animated.View style={[styles.otpRow, { transform: [{ translateX: shakeAnim }] }]}>
            {otp.map((digit, i) => (
              <View
                key={i}
                style={[
                  styles.otpBox,
                  digit ? styles.otpBoxFilled : null,
                  error ? styles.otpBoxError : null,
                ]}
              >
                <TextInput
                  ref={(r) => { inputRefs.current[i] = r; }}
                  style={styles.otpInput}
                  value={digit}
                  onChangeText={(t) => handleChange(t, i)}
                  onKeyPress={(e) => handleKeyPress(e, i)}
                  keyboardType="number-pad"
                  maxLength={1}
                  selectTextOnFocus
                  caretHidden
                />
                {!digit && <View style={styles.cursor} />}
              </View>
            ))}
          </Animated.View>

          {!!error && <Text style={styles.errorText}>{error}</Text>}

          {/* Resend */}
          <View style={styles.resendRow}>
            <Text style={styles.resendLabel}>Resend OTP in </Text>
            {resendTimer > 0 ? (
              <Text style={styles.resendTimer}>00:{String(resendTimer).padStart(2, '0')}</Text>
            ) : null}
          </View>
          {resendTimer === 0 && (
            <Pressable onPress={handleResend} disabled={resending}>
              <Text style={styles.resendLink}>
                {resending ? 'Sending...' : 'Resend OTP'}
              </Text>
            </Pressable>
          )}

          {/* Change Number */}
          <Pressable onPress={() => router.back()} style={styles.changeNumBtn}>
            <Text style={styles.changeNumText}>Change Number</Text>
          </Pressable>

          {/* Verify Button */}
          <TouchableOpacity
            style={styles.verifyBtn}
            onPress={() => handleVerify()}
            disabled={loading || otp.join('').length !== OTP_LENGTH}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['#1479F8', '#0D63D8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.verifyBtnGradient}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.verifyBtnText}>Verify & Continue</Text>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  kav: { flex: 1 },

  header: {
    paddingHorizontal: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.surfaceLight,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.sm,
  },
  backIcon: {
    fontSize: 26,
    color: Colors.textPrimary,
    lineHeight: 30,
  },

  content: {
    flex: 1,
    paddingHorizontal: Spacing.xl,
    gap: Spacing.lg,
  },

  title: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['3xl'],
    color: Colors.textPrimary,
  },
  subtitle: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.base,
    color: Colors.textSecondary,
    lineHeight: 24,
  },
  phoneHighlight: {
    fontFamily: Typography.fontFamily.bold,
    color: Colors.textPrimary,
  },

  otpRow: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  otpBox: {
    width: 48,
    height: 56,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 1.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  otpBoxFilled: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primaryFade2,
  },
  otpBoxError: {
    borderColor: Colors.error,
    backgroundColor: Colors.errorLight,
  },
  otpInput: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    textAlign: 'center',
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize['2xl'],
    color: Colors.textPrimary,
  },
  cursor: {
    width: 2,
    height: 24,
    backgroundColor: Colors.primary,
    borderRadius: 1,
  },
  errorText: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.error,
    textAlign: 'center',
  },

  resendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: Spacing.sm,
  },
  resendLabel: {
    fontFamily: Typography.fontFamily.regular,
    fontSize: Typography.fontSize.sm,
    color: Colors.textSecondary,
  },
  resendTimer: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primary,
  },
  resendLink: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primary,
    textAlign: 'center',
  },
  changeNumBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  changeNumText: {
    fontFamily: Typography.fontFamily.semiBold,
    fontSize: Typography.fontSize.sm,
    color: Colors.primary,
    textDecorationLine: 'underline',
  },

  verifyBtn: {
    borderRadius: BorderRadius.md,
    overflow: 'hidden',
    marginTop: Spacing.md,
    ...Shadows.blue,
  },
  verifyBtnGradient: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifyBtnText: {
    fontFamily: Typography.fontFamily.bold,
    fontSize: Typography.fontSize.md,
    color: '#FFFFFF',
    letterSpacing: Typography.letterSpacing.wide,
  },
});
