import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { Typography } from '../../constants/theme';
import { useCoupons } from '../../hooks/useCoupons';
import { useLanguage } from '../../i18n';
import type { Coupon } from '../../api/client';
import { rupees, visibleCoupons } from './homeCatalog';
import { Tap } from '../common/Tap';

function Ticket({ coupon, width }: { coupon: Coupon; width: number }) {
  const { t, language } = useLanguage();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const te = language === 'te';
  const value = coupon.discountType === 'PERCENTAGE'
    ? coupon.discountVal + '%' : rupees(Number(coupon.discountVal));
  const title = te ? value + ' తగ్గింపు' : (coupon.discountType === 'PERCENTAGE' ? '' : 'Flat ') + value + ' Off';
  const minimum = Number(coupon.minOrderValue);
  const cap = Number(coupon.maxDiscountAmount);
  const subtitle = minimum > 0 ? (te ? rupees(minimum) + ' పై ఆర్డర్లకు' : 'On orders above ' + rupees(minimum))
    : cap > 0 ? (te ? 'గరిష్ఠ తగ్గింపు ' : 'Save up to ') + rupees(cap) : t('couponHint');
  const copy = async () => {
    try {
      const ok = await Clipboard.setStringAsync(coupon.code);
      if (!ok) throw new Error('Clipboard unavailable');
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      Alert.alert(t('copyFailed'), coupon.code);
    }
  };
  const compact = width < 164;

  return (
    <Tap scale={0.975} style={[styles.ticket, { width }]} onPress={copy}
      accessibilityLabel={[title, subtitle, copied ? t('copied') : t('copyOffer'), coupon.code].join(', ')}>
      <LinearGradient colors={['#EFF8FF', '#E6F6FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={[styles.fill, compact && styles.compact]}>
        <Text style={[styles.title, compact && { fontSize: 16 }]}>{title}</Text>
        <Text style={[styles.subtitle, compact && { fontSize: 11.5 }]}>{subtitle}</Text>
        <View style={styles.grow} />
        <View style={[styles.code, compact && styles.compactCode, copied && styles.success]}>
          <Text style={[styles.codeText, compact && { fontSize: 12 }, copied && styles.successText]} adjustsFontSizeToFit
            numberOfLines={1} minimumFontScale={0.7} accessibilityLiveRegion="polite">
            {copied ? t('copied') : coupon.code}
          </Text>
          <Ionicons name={copied ? 'checkmark-circle' : 'copy-outline'} size={16} color={copied ? '#087C44' : BLUE} />
        </View>
      </LinearGradient>
      <View style={[styles.notch, styles.left]} />
      <View style={[styles.notch, styles.right]} />
    </Tap>
  );
}

export function HomeOffersSection() {
  const { data } = useCoupons();
  const { t } = useLanguage();
  const { width, fontScale, height } = useWindowDimensions();
  const offers = visibleCoupons(Array.isArray(data) ? data : []);
  if (!offers.length) return null;
  const twoAcross = (width - 44) / fontScale >= 264;
  const cardWidth = Math.floor(Math.min(268, twoAcross ? (width - 44) / 2 : width - 62));

  return (
    <View style={[styles.section, height < 750 && { marginTop: 7 }]}>
      <View style={[styles.heading, height < 750 && { marginBottom: 8 }]}>
        <Ionicons name="pricetag" size={20} color={BLUE} />
        <Text style={styles.label} accessibilityRole="header">{t('exclusiveOffers')}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}
        snapToInterval={cardWidth + 12} decelerationRate="fast">
        {offers.map(coupon => <Ticket key={coupon.couponId || coupon.code} coupon={coupon} width={cardWidth} />)}
      </ScrollView>
    </View>
  );
}

const BLUE = '#075EE7';
const font = Typography.fontFamily;
const styles = StyleSheet.create({
  section: { marginTop: 12 },
  heading: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 15 },
  label: { fontFamily: font.extraBold, fontSize: 19, letterSpacing: -0.35, color: '#0B1635', flex: 1 },
  list: { paddingHorizontal: 16, gap: 12, paddingBottom: 4 },
  ticket: { backgroundColor: '#EBF7FF', borderRadius: 11, borderWidth: 1, borderColor: '#84C4FA', overflow: 'hidden' },
  fill: { flex: 1, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 10, minHeight: 100 },
  compact: { paddingHorizontal: 10, minHeight: 90, paddingVertical: 7 },
  title: { fontFamily: font.extraBold, color: '#091638', fontSize: 19, letterSpacing: -0.4 },
  subtitle: { marginTop: 4, fontFamily: font.regular, color: '#535965', fontSize: 13 },
  grow: { flex: 1, minHeight: 9 },
  code: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', maxWidth: '100%',
    backgroundColor: '#D5EBFF', borderRadius: 8, minHeight: 28, paddingHorizontal: 10, paddingVertical: 4 },
  compactCode: { paddingHorizontal: 6, gap: 5 },
  codeText: { fontFamily: font.extraBold, fontSize: 13, flexShrink: 1, color: BLUE },
  success: { backgroundColor: '#D7F6E9' },
  successText: { color: '#087C44' },
  notch: { position: 'absolute', top: '50%', borderRadius: 9, width: 16, height: 16, marginTop: -8,
    backgroundColor: '#FAFBFD', borderWidth: 1, borderColor: '#84C4FA' },
  left: { left: -9 },
  right: { right: -9 },
});
