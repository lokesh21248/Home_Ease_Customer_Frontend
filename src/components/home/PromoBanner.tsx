import React, { useCallback, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { Banner } from '../../api/client';

interface PromoBannerProps {
  banners?: Banner[];
  onPress?: (targetId: string, title: string) => void;
  overlapHero?: boolean;
}

const HORIZONTAL_PADDING = 16;
const BANNER_RADIUS = 18;
const BANNER_ASPECT_RATIO = 434 / 189;
const PRIMARY_BLUE = '#075EE7';
const INACTIVE_DOT = '#CBD5E1';

export function PromoBanner({ banners = [], onPress }: PromoBannerProps) {
  const { width: screenWidth } = useWindowDimensions();
  const [activeDot, setActiveDot] = useState(0);

  const bannerList = Array.isArray(banners)
    ? banners.filter((b) => b && b.isActive !== false && Boolean(b.imageUrl))
    : [];

  const updateActiveSlide = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (screenWidth <= 0 || bannerList.length <= 1) return;
      const offsetX = event.nativeEvent.contentOffset.x;
      const index = Math.round(offsetX / screenWidth);
      if (index >= 0 && index < bannerList.length) {
        setActiveDot((prev) => (prev === index ? prev : index));
      }
    },
    [screenWidth, bannerList.length]
  );

  if (bannerList.length === 0 || screenWidth <= 0) {
    return null;
  }

  const bannerWidth = Math.max(200, Math.floor(screenWidth - HORIZONTAL_PADDING * 2));
  const bannerHeight = Math.round(bannerWidth / BANNER_ASPECT_RATIO);

  return (
    <View style={styles.container} testID="home-promo-banner">
      <ScrollView
        horizontal
        pagingEnabled
        scrollEnabled={bannerList.length > 1}
        showsHorizontalScrollIndicator={false}
        onScroll={updateActiveSlide}
        onMomentumScrollEnd={updateActiveSlide}
        scrollEventThrottle={16}
        decelerationRate="fast"
        style={{ width: screenWidth, height: bannerHeight }}
        contentContainerStyle={styles.scrollContainer}
      >
        {bannerList.map((banner, idx) => (
          <View
            key={banner.bannerId || `banner-${idx}`}
            style={[styles.slideWrap, { width: screenWidth, height: bannerHeight }]}
          >
            <Pressable
              onPress={() => onPress?.(banner.targetId, banner.title)}
              accessibilityRole="button"
              accessibilityLabel={banner.title || 'Promotional Banner'}
            >
              <View
                style={[
                  styles.bannerCard,
                  {
                    width: bannerWidth,
                    height: bannerHeight,
                  },
                ]}
              >
                <Image
                  source={{ uri: banner.imageUrl }}
                  style={{ width: bannerWidth, height: bannerHeight }}
                  contentFit="cover"
                  transition={180}
                />
              </View>
            </Pressable>
          </View>
        ))}
      </ScrollView>

      {bannerList.length > 1 ? (
        <View style={styles.dotsRow} accessibilityLabel="Banner pagination">
          {bannerList.map((banner, idx) => (
            <View
              key={banner.bannerId || `dot-${idx}`}
              style={[
                styles.dot,
                activeDot === idx ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 14,
    width: '100%',
  },
  scrollContainer: {
    alignItems: 'center',
  },
  slideWrap: {
    paddingHorizontal: HORIZONTAL_PADDING,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerCard: {
    borderRadius: BANNER_RADIUS,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E6ECF5',
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 18,
    backgroundColor: PRIMARY_BLUE,
  },
  dotInactive: {
    width: 6,
    backgroundColor: INACTIVE_DOT,
  },
});
