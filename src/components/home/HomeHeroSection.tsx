import React, { useMemo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUserLocation } from '../../hooks/useUserLocation';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';

interface HomeHeroSectionProps {
  onLocationPress?: () => void;
  onNotificationPress?: () => void;
  unreadCount?: number;
  hasBanners?: boolean;
}

const PRIMARY_BLUE = '#075EE7';
const FONT = Typography.fontFamily;

export function HomeHeroSection({
  onLocationPress,
  onNotificationPress,
  unreadCount,
}: HomeHeroSectionProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { address, loading: isLocationLoading } = useUserLocation();
  const { cart } = useCart();
  const { language, toggleLanguage, t } = useLanguage();

  const isCompact = screenWidth < 350;

  const { areaTitle, locationSubtitle } = useMemo(() => {
    const selectedAddr = cart.selectedAddress;
    const rawArea = (
      address?.area ||
      address?.shortAddress ||
      selectedAddr?.title ||
      ''
    ).trim();
    const rawCity = (selectedAddr?.city || address?.city || '').trim();
    const rawPincode = (selectedAddr?.pincode || address?.pincode || '')
      .replace(/\D/g, '')
      .trim();

    const primaryTitle =
      rawArea ||
      rawCity ||
      (isLocationLoading ? t('detectingLocation') : t('selectLocation'));

    let subtitle = '';
    if (rawArea && rawCity && rawArea.toLowerCase() !== rawCity.toLowerCase()) {
      subtitle = `${rawArea}, ${rawCity}${rawPincode ? ` - ${rawPincode}` : ''}`;
    } else if (rawCity) {
      subtitle = rawPincode ? `${rawCity} - ${rawPincode}` : rawCity;
    } else if (address?.formattedAddress) {
      const base = address.formattedAddress.trim();
      subtitle =
        rawPincode && !base.includes(rawPincode) ? `${base} - ${rawPincode}` : base;
    } else if (selectedAddr?.addressLine) {
      const base = selectedAddr.addressLine.trim();
      subtitle =
        rawPincode && !base.includes(rawPincode) ? `${base} - ${rawPincode}` : base;
    } else if (rawPincode) {
      subtitle = rawPincode;
    } else {
      subtitle = isLocationLoading
        ? t('detectingLocationSub')
        : t('tapToSelectLocation');
    }

    return { areaTitle: primaryTitle, locationSubtitle: subtitle };
  }, [cart.selectedAddress, address, isLocationLoading, t]);

  const handleLocation = () => {
    if (onLocationPress) onLocationPress();
    else router.push('/location/select');
  };

  const handleNotification = () => {
    if (onNotificationPress) onNotificationPress();
    else router.push('/(tabs)/notifications');
  };

  const safeTop = Math.max(insets.top, Platform.OS === 'android' ? 12 : 10) + 8;

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: safeTop,
          paddingBottom: 18,
        },
      ]}
    >
      <View style={styles.topBar}>
        <View style={styles.locationFlexSlot}>
          <Pressable
            testID="home-location-selector"
            onPress={handleLocation}
            accessibilityRole="button"
            accessibilityLabel={`${areaTitle}, ${locationSubtitle}`}
          >
            <View style={styles.locationContainer}>
              <View style={[styles.locationPinBox, isCompact && styles.locationPinBoxCompact]}>
                <Ionicons name="location-sharp" size={18} color="#FFFFFF" />
              </View>

              <View style={styles.locationTextCol}>
                <View style={styles.locationTitleRow}>
                  <Text
                    style={[styles.locationTitle, isCompact && styles.locationTitleCompact]}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {areaTitle}
                  </Text>
                  <Ionicons
                    name="chevron-down"
                    size={14}
                    color="#FFFFFF"
                    style={styles.chevronIcon}
                  />
                </View>
                <Text
                  style={[styles.locationSub, isCompact && styles.locationSubCompact]}
                  numberOfLines={1}
                  ellipsizeMode="tail"
                >
                  {locationSubtitle}
                </Text>
              </View>
            </View>
          </Pressable>
        </View>

        <View style={styles.rightActionsRow}>
          <Pressable
            testID="home-language-toggle"
            onPress={() => void toggleLanguage()}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Switch language between English and Telugu"
          >
            <View style={[styles.langPill, isCompact && styles.langPillCompact]}>
              <Text style={[styles.langText, language === 'en' && styles.langActive]}>
                EN
              </Text>
              <Text style={styles.langSep}>|</Text>
              <Text style={[styles.langText, language === 'te' && styles.langActive]}>
                తె
              </Text>
            </View>
          </Pressable>

          <Pressable
            testID="home-notifications-button"
            onPress={handleNotification}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Notifications${unreadCount ? `, ${unreadCount} active` : ''}`}
          >
            <View style={[styles.bellButton, isCompact && styles.bellButtonCompact]}>
              <Ionicons name="notifications-outline" size={19} color="#FFFFFF" />
              {unreadCount != null && unreadCount > 0 ? (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: PRIMARY_BLUE,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 8,
  },
  locationFlexSlot: {
    flex: 1,
    minWidth: 0,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  pressed: {
    opacity: 0.85,
  },
  locationPinBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  locationPinBoxCompact: {
    width: 34,
    height: 34,
    borderRadius: 10,
    marginRight: 8,
  },
  locationTextCol: {
    flex: 1,
    minWidth: 0,
  },
  locationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  locationTitle: {
    fontFamily: FONT.bold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  locationTitleCompact: {
    fontSize: 14.5,
  },
  chevronIcon: {
    marginLeft: 4,
    flexShrink: 0,
  },
  locationSub: {
    fontFamily: FONT.medium,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.88)',
    marginTop: 2,
  },
  locationSubCompact: {
    fontSize: 11,
  },
  rightActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    gap: 5,
  },
  langPillCompact: {
    height: 34,
    paddingHorizontal: 8,
    gap: 4,
  },
  langText: {
    fontFamily: FONT.semiBold,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  langActive: {
    fontFamily: FONT.extraBold,
    color: '#FFFFFF',
  },
  langSep: {
    fontFamily: FONT.regular,
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.45)',
  },
  bellButton: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellButtonCompact: {
    width: 34,
    height: 34,
  },
  bellBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: '#EF4444',
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    borderColor: PRIMARY_BLUE,
  },
  bellBadgeText: {
    fontFamily: FONT.bold,
    color: '#FFFFFF',
    fontSize: 8,
  },
});
