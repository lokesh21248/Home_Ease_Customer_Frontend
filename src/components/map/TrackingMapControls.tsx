/**
 * Two explicit camera choices for the live tracking map:
 *   - "Full route": frame the worker, the destination and the whole blue road line (the default view).
 *   - "Follow": keep the worker centred as they move. A manual pan or zoom switches it off again.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle, StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface TrackingMapControlsProps {
  following: boolean;
  onShowFullRoute: () => void;
  onToggleFollow: () => void;
  /** Disable "Follow" until the worker's position is known. */
  followDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function TrackingMapControls({
  following,
  onShowFullRoute,
  onToggleFollow,
  followDisabled = false,
  style,
}: TrackingMapControlsProps) {
  return (
    <View style={[styles.row, style]} pointerEvents="box-none">
      <Pressable
        style={[styles.pill, !following && styles.pillActive]}
        onPress={onShowFullRoute}
        accessibilityRole="button"
        accessibilityLabel="Show full route"
        accessibilityState={{ selected: !following }}
        testID="map-show-full-route"
      >
        <Ionicons name="scan-outline" size={15} color={!following ? '#FFFFFF' : '#1E293B'} />
        <Text style={[styles.pillText, !following && styles.pillTextActive]}>Full route</Text>
      </Pressable>
      <Pressable
        style={[styles.pill, following && styles.pillActive, followDisabled && styles.pillDisabled]}
        onPress={onToggleFollow}
        disabled={followDisabled}
        accessibilityRole="button"
        accessibilityLabel={following ? 'Stop following the partner' : 'Follow partner'}
        accessibilityState={{ selected: following, disabled: followDisabled }}
        testID="map-follow-worker"
      >
        <Ionicons name={following ? 'navigate' : 'navigate-outline'} size={15} color={following ? '#FFFFFF' : '#1E293B'} />
        <Text style={[styles.pillText, following && styles.pillTextActive]}>Follow</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    left: 12,
    flexDirection: 'row',
    gap: 8,
    zIndex: 20,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  pillActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  pillDisabled: {
    opacity: 0.45,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
});

export default TrackingMapControls;
