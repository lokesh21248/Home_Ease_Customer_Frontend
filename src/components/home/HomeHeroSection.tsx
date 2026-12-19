import React from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUserLocation } from '../../hooks/useUserLocation';
import { useCart } from '../../context/CartContext';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';
import { Tap } from '../common/Tap';

interface Props {
  onLocationPress: () => void;
  onNotificationPress: () => void;
  unreadCount: number;
}

export function HomeHeroSection({ onLocationPress, onNotificationPress, unreadCount }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const { address, loading } = useUserLocation();
  const { cart } = useCart();
  const { language, toggleLanguage, t } = useLanguage();
  const selected = cart.selectedAddress;
  const sameArea = !selected || selected.pincode === address?.pincode;
  const area = (sameArea && (address?.area || address?.shortAddress)) ||
    selected?.addressLine?.split(',')[0] || selected?.city || address?.city;
  const title = area || (loading ? t('locating') : t('chooseLocation'));
  const city = selected?.city || address?.city;
  const pin = selected?.pincode || address?.pincode;
  const location = (width / fontScale < 345 && city) ||
    [area, city !== area && city].filter(Boolean).join(', ') || address?.formattedAddress;
  const detail = [location, pin].filter(Boolean).join(' - ') || t('chooseAddress');
  const compact = width / fontScale < 370;

  return (
    <View style={styles.header}>
      <Tap style={styles.location} scale={0.99} accessibilityLabel={detail} onPress={onLocationPress}>
        <View style={[styles.pin, compact && styles.small]}><Ionicons name="location" color="white" size={19} /></View>
        <View style={styles.locationText}>
          <View style={styles.row}>
            <Text style={styles.title} numberOfLines={1}>{title}</Text>
            <Ionicons name="chevron-down" size={15} color="white" />
          </View>
          <Text numberOfLines={compact ? 2 : 1} style={[styles.detail, compact && styles.compact]}>{detail}</Text>
        </View>
      </Tap>
      <Tap style={styles.language} hitSlop={4} onPress={() => void toggleLanguage()}
        accessibilityLabel={language === 'en' ? 'Switch to Telugu' : 'ఇంగ్లీష్‌కి మార్చండి'}>
        <Text style={[styles.languageText, language === 'en' && styles.active]}>EN</Text>
        <View style={styles.separator} />
        <Text style={[styles.languageText, language === 'te' && styles.active]}>తె</Text>
      </Tap>
      <Tap style={styles.bell} onPress={onNotificationPress} hitSlop={4} accessibilityLabel={t('notifications')}>
        <Ionicons name="notifications" size={19} color="white" />
        {unreadCount > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text></View>}
      </Tap>
    </View>
  );
}

const font = Typography.fontFamily;
const glass = { backgroundColor: 'rgba(255,255,255,0.17)', borderColor: 'rgba(255,255,255,0.3)', borderWidth: 1 };
const styles = StyleSheet.create({
  header: { backgroundColor: '#075EE7', paddingHorizontal: 16, paddingTop: 7, paddingBottom: 44,
    borderBottomLeftRadius: 30, borderBottomRightRadius: 30, flexDirection: 'row', alignItems: 'center', gap: 8 },
  location: { flexDirection: 'row', flex: 1, alignItems: 'center', gap: 9, minHeight: 44 },
  pin: { ...glass, width: 37, height: 37, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  small: { width: 32, height: 32 },
  locationText: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  title: { color: 'white', fontFamily: font.bold, fontSize: 16, flexShrink: 1 },
  detail: { color: 'white', fontFamily: font.regular, fontSize: 12, lineHeight: 15 },
  compact: { fontSize: 11, lineHeight: 14 },
  language: { ...glass, minHeight: 34, borderRadius: 12, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: 9, gap: 5 },
  languageText: { fontSize: 11, color: '#DFECFF', fontFamily: font.medium },
  active: { color: 'white', fontFamily: font.bold },
  separator: { width: 1, height: 12, backgroundColor: '#FFFFFF80' },
  bell: { ...glass, borderRadius: 13, height: 37, width: 37, justifyContent: 'center', alignItems: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, paddingHorizontal: 4, backgroundColor: 'white', borderRadius: 9 },
  badgeText: { color: '#075EE7', fontSize: 10, fontFamily: font.bold },
});
