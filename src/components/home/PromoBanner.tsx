import React, { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useReducedMotion } from 'react-native-reanimated';
import type { Banner } from '../../api/client';
import { Tap } from '../common/Tap';

interface Props {
  banners?: Banner[];
  onPress: (banner: Banner) => void;
}

export function PromoBanner({ banners, onPress }: Props) {
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState<string[]>([]);
  const slides = Array.isArray(banners) ? banners.filter(b =>
    b?.isActive !== false && !!b?.imageUrl && !failed.includes(b.imageUrl)) : [];
  if (!slides.length) return null;

  return <Carousel key={width + slides.map(b => b.imageUrl).join('|')} width={width} slides={slides} onPress={onPress}
    onError={uri => setFailed(prev => [...prev, uri])} />;
}

function Carousel({
  width, slides, onPress, onError,
}: { width: number; slides: Banner[]; onPress: Props['onPress']; onError: (uri: string) => void }) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const cardWidth = Math.min(width - 32, 630);
  return (
    <View style={styles.wrap}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        decelerationRate="fast" scrollEventThrottle={32} onScroll={event => {
          const page = Math.round(event.nativeEvent.contentOffset.x / width);
          if (page >= 0 && page < slides.length) setIndex(page);
        }}>
        {slides.map(banner => (
          <View key={banner.bannerId || banner.imageUrl} style={[styles.slide, { width }]}>
            <Tap scale={0.985} style={[styles.card, { width: cardWidth }]}
              accessibilityLabel={banner.title} onPress={() => onPress(banner)}>
              <Image style={styles.image} source={{ uri: banner.imageUrl }} contentFit="cover"
                contentPosition={{ left: '50%', top: '38%' }} transition={reduced ? 0 : 180} cachePolicy="memory-disk"
                onError={() => onError(banner.imageUrl)} />
            </Tap>
          </View>
        ))}
      </ScrollView>
      {slides.length > 1 && (
        <View style={styles.dots}>
          {slides.map((banner, i) => <View key={banner.bannerId || banner.imageUrl}
            style={[styles.dot, index === i && styles.selected]} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: -30 },
  slide: { alignItems: 'center', paddingBottom: 10 },
  card: { aspectRatio: 2.14, borderRadius: 19, borderWidth: 1.5, borderColor: 'white', backgroundColor: '#EAF1FC',
    elevation: 4, shadowColor: '#142442', shadowRadius: 6, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.14 },
  image: { width: '100%', height: '100%', borderRadius: 17.5 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, alignItems: 'center', height: 7 },
  dot: { height: 6, width: 6, borderRadius: 4, backgroundColor: '#CFD2D7' },
  selected: { width: 21, backgroundColor: '#075EE7' },
});
