import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LayoutGrid, Calendar, Heart, User } from 'lucide-react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useLanguage } from '../../i18n';
import { Typography } from '../../constants/theme';

export type TabKey = 'index' | 'categories' | 'bookings' | 'wishlist' | 'profile';

interface NavItemConfig {
  key: TabKey;
  label: string;
  icon: (color: string, active: boolean) => React.ReactNode;
  route: string;
}

interface BottomNavigationProps {
  activeTab?: TabKey;
  onTabPress?: (key: TabKey) => void;
  state?: any;
  descriptors?: any;
  navigation?: any;
}

const PRIMARY_BLUE = '#075EE7';
const INACTIVE_GRAY = '#64748B';
const BORDER_LIGHT = '#E6ECF5';
const FONT = Typography.fontFamily;

export function BottomNavigation({
  activeTab = 'index',
  onTabPress,
  state,
  navigation,
}: BottomNavigationProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 6);

  const currentTab: TabKey = state
    ? (state.routes[state.index]?.name as TabKey) || activeTab
    : activeTab;

  const NAV_ITEMS: NavItemConfig[] = [
    {
      key: 'index',
      label: t('tabHome'),
      route: '/(tabs)',
      icon: (color, active) => (
        <Ionicons
          name={active ? 'home' : 'home-outline'}
          size={22}
          color={color}
        />
      ),
    },
    {
      key: 'categories',
      label: t('tabServices'),
      route: '/(tabs)/categories',
      icon: (color, active) => (
        <LayoutGrid size={22} color={color} strokeWidth={active ? 2.3 : 1.85} />
      ),
    },
    {
      key: 'bookings',
      label: t('tabBookings'),
      route: '/(tabs)/bookings',
      icon: (color, active) => (
        <Calendar size={22} color={color} strokeWidth={active ? 2.3 : 1.85} />
      ),
    },
    {
      key: 'wishlist',
      label: t('tabWishlist'),
      route: '/(tabs)/wishlist',
      icon: (color, active) => (
        <Heart size={22} color={color} strokeWidth={active ? 2.3 : 1.85} />
      ),
    },
    {
      key: 'profile',
      label: t('tabProfile'),
      route: '/(tabs)/profile',
      icon: (color, active) => (
        <User size={22} color={color} strokeWidth={active ? 2.3 : 1.85} />
      ),
    },
  ];

  const handlePress = (item: NavItemConfig) => {
    if (onTabPress) {
      onTabPress(item.key);
    }
    if (navigation && state) {
      const event = navigation.emit({
        type: 'tabPress',
        target: state.routes.find((r: any) => r.name === item.key)?.key,
        canPreventDefault: true,
      });
      if (!event.defaultPrevented) {
        navigation.navigate(item.key);
      }
    } else {
      router.push(item.route as any);
    }
  };

  return (
    <View
      testID="bottom-navigation"
      style={[styles.container, { paddingBottom: bottomInset }]}
    >
      <View style={styles.navRow}>
        {NAV_ITEMS.map((item) => {
          const isActive = currentTab === item.key;
          const color = isActive ? PRIMARY_BLUE : INACTIVE_GRAY;

          return (
            <View key={item.key} style={styles.navItemCell}>
              <Pressable
                testID={`bottom-tab-${item.key}`}
                onPress={() => handlePress(item)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={item.label}
              >
                <View style={styles.navItemTouch}>
                  <View style={styles.indicatorSlot}>
                    {isActive ? <View style={styles.activeIndicator} /> : null}
                  </View>

                  <View style={styles.iconContainer}>
                    {item.icon(color, isActive)}
                  </View>

                  <Text
                    style={[
                      styles.label,
                      isActive ? styles.labelActive : styles.labelInactive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {item.label}
                  </Text>
                </View>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: BORDER_LIGHT,
  },
  navRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'stretch',
    height: 58,
  },
  navItemCell: {
    flex: 1,
    minWidth: 0,
  },
  navItemTouch: {
    height: 58,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  indicatorSlot: {
    height: 3,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 4,
  },
  activeIndicator: {
    width: 24,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: PRIMARY_BLUE,
  },
  iconContainer: {
    width: 26,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 11,
    marginTop: 3,
    textAlign: 'center',
  },
  labelActive: {
    fontFamily: FONT.bold,
    color: PRIMARY_BLUE,
  },
  labelInactive: {
    fontFamily: FONT.medium,
    color: INACTIVE_GRAY,
  },
});
