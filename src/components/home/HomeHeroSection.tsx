import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUserLocation } from '../../hooks/useUserLocation';
import { useLanguage } from '../../i18n';

interface HomeHeroSectionProps {
  onLocationPress?: () => void;
  onNotificationPress?: () => void;
  onInstantBookPress?: () => void;
  onSchedulePress?: () => void;
  unreadCount?: number;
  searchQuery?: string;
  onSearchChange?: (text: string) => void;
}

const PRIMARY_BLUE = '#155EEF';

export function HomeHeroSection({
  onLocationPress,
  onNotificationPress,
  onInstantBookPress,
  onSchedulePress,
  unreadCount,
  searchQuery = '',
  onSearchChange,
}: HomeHeroSectionProps) {
  const insets = useSafeAreaInsets();
  const { address, loading: isLocationLoading } = useUserLocation();
  const { language, toggleLanguage, t } = useLanguage();

  const areaTitle =
    address?.area || address?.city || (isLocationLoading ? 'Detecting...' : 'Select Location');
  const fullAddress =
    address?.formattedAddress ||
    (address?.area && address?.city
      ? `${address.area}, ${address.city}${address.pincode ? ` - ${address.pincode}` : ''}`
      : isLocationLoading
      ? 'Detecting your service location...'
      : 'Tap to choose your service address');

  const handleLocation = () => {
    if (onLocationPress) onLocationPress();
    else router.push({ pathname: '/location/select', params: { mode: 'map' } });
  };

  const handleNotification = () => {
    if (onNotificationPress) onNotificationPress();
    else router.push('/(tabs)/notifications');
  };

  const handleInstant = () => {
    if (onInstantBookPress) onInstantBookPress();
    else router.push({ pathname: '/(tabs)/categories', params: { bookingType: 'INSTANT' } });
  };

  const handleSchedule = () => {
    if (onSchedulePress) onSchedulePress();
    else router.push({ pathname: '/(tabs)/categories', params: { bookingType: 'SCHEDULED' } });
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 20) + 8 }]}>
      {/* Top Bar: Location + Language Toggle + Notifications */}
      <View style={styles.topBar}>
        <Pressable
          style={styles.locationContainer}
          onPress={handleLocation}
          accessibilityRole="button"
          accessibilityLabel={`Location: ${areaTitle}`}
        >
          <View style={styles.locationPinCircle}>
            <Ionicons name="location-sharp" size={18} color="#FFFFFF" />
          </View>
          <View style={styles.locationTextCol}>
            <View style={styles.locationTitleRow}>
              <Text style={styles.locationTitle} numberOfLines={1}>
                {areaTitle}
              </Text>
              <Ionicons name="chevron-down" size={14} color="#FFFFFF" style={{ marginLeft: 4 }} />
            </View>
            <Text style={styles.locationSub} numberOfLines={1}>
              {fullAddress}
            </Text>
          </View>
        </Pressable>

        <View style={styles.rightActionsRow}>
          <Pressable
            style={styles.langChip}
            onPress={() => void toggleLanguage()}
            accessibilityRole="button"
            accessibilityLabel="Switch language between English and Telugu"
          >
            <Text style={[styles.langText, language === 'en' && styles.langActive]}>EN</Text>
            <Text style={styles.langSep}>|</Text>
            <Text style={[styles.langText, language === 'te' && styles.langActive]}>తె</Text>
          </Pressable>

          <Pressable
            style={styles.bellButton}
            onPress={handleNotification}
            accessibilityRole="button"
            accessibilityLabel={`Notifications${unreadCount ? `, ${unreadCount} active` : ''}`}
          >
            <Ionicons name="notifications-outline" size={20} color="#FFFFFF" />
            {unreadCount != null && unreadCount > 0 ? (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
        </View>
      </View>

      {/* Clean Brand & Hero Value Proposition */}
      <View style={styles.heroCopy}>
        <Text style={styles.brandTag}>{t('brandName')}</Text>
        <Text style={styles.heroTitle}>{t('heroTitle')}</Text>
        <Text style={styles.heroSubtitle}>{t('heroSubtitle')}</Text>
      </View>

      {/* Search Services Bar */}
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={18} color={PRIMARY_BLUE} />
        <TextInput
          style={styles.searchInput}
          placeholder={t('searchPlaceholder')}
          placeholderTextColor="#64748B"
          value={searchQuery}
          onChangeText={onSearchChange}
          returnKeyType="search"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('searchPlaceholder')}
        />
        {searchQuery.length > 0 ? (
          <Pressable
            onPress={() => onSearchChange?.('')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('clearSearch')}
          >
            <Ionicons name="close-circle" size={18} color="#64748B" />
          </Pressable>
        ) : null}
      </View>

      {/* Two Clear Direct-Booking Quick Actions */}
      <View style={styles.quickCardsRow}>
        <Pressable
          style={({ pressed }) => [styles.quickCard, pressed && styles.quickCardPressed]}
          onPress={handleInstant}
          accessibilityRole="button"
          accessibilityLabel={t('bookInstant')}
        >
          <View style={styles.quickIconCircle}>
            <Ionicons name="flash" size={20} color={PRIMARY_BLUE} />
          </View>
          <View style={styles.quickTextWrap}>
            <Text style={styles.quickTitle} numberOfLines={1}>
              {t('bookInstant')}
            </Text>
            <Text style={styles.quickSub} numberOfLines={1}>
              {t('bookInstantSub')}
            </Text>
          </View>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.quickCard, pressed && styles.quickCardPressed]}
          onPress={handleSchedule}
          accessibilityRole="button"
          accessibilityLabel={t('scheduleLater')}
        >
          <View style={styles.quickIconCircle}>
            <Ionicons name="calendar" size={20} color={PRIMARY_BLUE} />
          </View>
          <View style={styles.quickTextWrap}>
            <Text style={styles.quickTitle} numberOfLines={1}>
              {t('scheduleLater')}
            </Text>
            <Text style={styles.quickSub} numberOfLines={1}>
              {t('scheduleLaterSub')}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: PRIMARY_BLUE,
    paddingBottom: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  locationPinCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  locationTextCol: {
    flex: 1,
  },
  locationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  locationSub: {
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.86)',
    marginTop: 1,
  },
  rightActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    gap: 4,
  },
  langText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  langActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  langSep: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  bellButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: '#EF4444',
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: PRIMARY_BLUE,
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '800',
  },
  heroCopy: {
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  brandTag: {
    fontSize: 12,
    fontWeight: '800',
    color: 'rgba(255, 255, 255, 0.86)',
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 28,
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.88)',
    marginTop: 5,
    lineHeight: 18,
  },
  searchContainer: {
    marginHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    height: '100%',
  },
  quickCardsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
  },
  quickCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 58,
  },
  quickCardPressed: {
    opacity: 0.9,
  },
  quickIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTextWrap: {
    flex: 1,
  },
  quickTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  quickSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
});
