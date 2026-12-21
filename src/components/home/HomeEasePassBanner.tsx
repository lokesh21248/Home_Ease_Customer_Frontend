import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { Crown } from 'lucide-react-native';
import { router } from 'expo-router';
import { Typography } from '../../constants/theme';

interface HomeEasePassBannerProps {
  visible?: boolean;
  headlinePrimary?: string;
  headlineHighlight?: string;
  imageUrl?: string;
  onPress?: () => void;
}

const PRIMARY_BLUE = '#075EE7';
const FONT = Typography.fontFamily;

export function HomeEasePassBanner({
  visible = true,
  headlinePrimary = 'Save More on',
  headlineHighlight = 'HomeEase Pass',
  imageUrl,
  onPress,
}: HomeEasePassBannerProps) {
  if (!visible) {
    return null;
  }

  const handleBannerPress = () => {
    if (onPress) {
      onPress();
    } else {
      router.push('/(tabs)/categories');
    }
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        activeOpacity={0.9}
        style={styles.bannerContainer}
        onPress={handleBannerPress}
        accessibilityRole="button"
        accessibilityLabel={`${headlinePrimary} ${headlineHighlight}`}
      >
        <View style={styles.bannerSurface}>
          <View style={styles.leftCol}>
            <View style={styles.pillBadge}>
              <Crown size={13} color={PRIMARY_BLUE} strokeWidth={2.4} style={{ marginRight: 4 }} />
              <Text style={styles.pillText}>HomeEase Pass</Text>
            </View>

            <Text style={styles.headline}>
              {headlinePrimary}
              {'\n'}
              <Text style={styles.headlineHighlight}>{headlineHighlight}</Text>
            </Text>
          </View>

          <View style={styles.rightGraphicsCol}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={styles.passImage}
                contentFit="contain"
                transition={150}
              />
            ) : (
              <View style={styles.passVectorCard}>
                <Crown size={32} color="#FACC15" strokeWidth={2.2} />
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: 16,
    marginTop: 14,
  },
  bannerContainer: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: PRIMARY_BLUE,
  },
  bannerSurface: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 12,
    paddingVertical: 14,
    minHeight: 108,
  },
  leftCol: {
    flex: 1,
    paddingRight: 8,
    justifyContent: 'center',
  },
  pillBadge: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  pillText: {
    fontFamily: FONT.extraBold,
    fontSize: 11,
    color: PRIMARY_BLUE,
  },
  headline: {
    fontFamily: FONT.extraBold,
    fontSize: 18,
    color: '#FFFFFF',
    lineHeight: 23,
    letterSpacing: -0.3,
  },
  headlineHighlight: {
    fontFamily: FONT.extraBold,
    color: '#FACC15',
  },
  rightGraphicsCol: {
    width: 120,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passImage: {
    width: '100%',
    height: '100%',
  },
  passVectorCard: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
