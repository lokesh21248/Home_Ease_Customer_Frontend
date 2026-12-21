import React from 'react';
import { Animated, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path } from 'react-native-svg';
import { Typography } from '../../constants/theme';

export interface DeliveryCenterPinProps {
  label?: string;
  pinLiftAnim?: Animated.Value;
  shadowScaleAnim?: Animated.Value;
}

const FONT = Typography.fontFamily;
const PIN_RED = '#EF4444';

export function DeliveryCenterPin({
  label = 'Deliver here',
  pinLiftAnim,
  shadowScaleAnim,
}: DeliveryCenterPinProps) {
  return (
    <View style={styles.overlay} pointerEvents="none" testID="map-center-pin">
      {/* Anchor group positioned so the bullseye center aligns with the exact center of the map */}
      <View style={styles.anchorBox}>
        {/* Concentric Target Crosshair Base centered at map focal point */}
        <Animated.View
          style={[
            styles.targetBaseWrap,
            shadowScaleAnim ? { transform: [{ scale: shadowScaleAnim }] } : null,
          ]}
        >
          <Svg width={78} height={42} viewBox="0 0 78 42">
            {/* Outer soft ground halo */}
            <Ellipse
              cx={39}
              cy={21}
              rx={35}
              ry={16.5}
              fill="rgba(100, 116, 139, 0.16)"
              stroke="rgba(100, 116, 139, 0.42)"
              strokeWidth={1.3}
            />
            {/* Middle target ring */}
            <Ellipse
              cx={39}
              cy={21}
              rx={21}
              ry={10}
              fill="rgba(255, 255, 255, 0.65)"
              stroke="rgba(71, 85, 105, 0.55)"
              strokeWidth={1.4}
            />
            {/* Crosshair ticks (Left, Right, Top, Bottom) */}
            <Line x1={3} y1={21} x2={15} y2={21} stroke="#64748B" strokeWidth={1.5} strokeLinecap="round" />
            <Line x1={63} y1={21} x2={75} y2={21} stroke="#64748B" strokeWidth={1.5} strokeLinecap="round" />
            <Line x1={39} y1={3} x2={39} y2={9} stroke="#64748B" strokeWidth={1.5} strokeLinecap="round" />
            <Line x1={39} y1={33} x2={39} y2={39} stroke="#64748B" strokeWidth={1.5} strokeLinecap="round" />
            {/* Inner bullseye dot */}
            <Ellipse cx={39} cy={21} rx={5.5} ry={3} fill="#334155" />
          </Svg>
        </Animated.View>

        {/* Animated Floating Callout + Red House Teardrop Pin */}
        <Animated.View
          style={[
            styles.pinStack,
            pinLiftAnim ? { transform: [{ translateY: pinLiftAnim }] } : null,
          ]}
        >
          {label ? (
            <View style={styles.calloutWrap}>
              <View style={styles.calloutBubble}>
                <Text style={styles.calloutText} numberOfLines={1}>
                  {label}
                </Text>
              </View>
              <View style={styles.calloutCaret} />
            </View>
          ) : null}

          <View style={styles.teardropSvgWrap}>
            <Svg width={52} height={62} viewBox="0 0 52 62">
              {/* Teardrop Pin Body */}
              <Path
                d="M26 3 C13.85 3 4 12.85 4 25 C4 39.8 22.8 56.4 25.1 58.35 C25.62 58.79 26.38 58.79 26.9 58.35 C29.2 56.4 48 39.8 48 25 C48 12.85 38.15 3 26 3 Z"
                fill={PIN_RED}
                stroke="#FFFFFF"
                strokeWidth={2.5}
              />
              {/* Inner White Circle */}
              <Circle cx={26} cy={24} r={13.5} fill="#FFFFFF" />
              {/* Crisp Red House Emblem */}
              <Path
                d="M26 15.2 L17.5 22.4 H20.2 V30.2 H24.3 V25.6 H27.7 V30.2 H31.8 V22.4 H34.5 L26 15.2 Z"
                fill={PIN_RED}
              />
            </Svg>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
  },
  anchorBox: {
    width: 160,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetBaseWrap: {
    position: 'absolute',
    top: 90 - 21, // Centers the 42px bullseye SVG vertically on the 180px box center (y = 90)
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinStack: {
    position: 'absolute',
    bottom: 90 - 2, // Places the bottom tip of the teardrop pin right on y = 90 bullseye center
    alignItems: 'center',
  },
  calloutWrap: {
    alignItems: 'center',
    marginBottom: 4,
  },
  calloutBubble: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#EEF2F7',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
      default: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.12,
        shadowRadius: 6,
      },
    }),
  },
  calloutText: {
    fontFamily: FONT.semiBold,
    fontSize: 12.5,
    color: '#0C1734',
    letterSpacing: -0.1,
  },
  calloutCaret: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
    marginTop: -1,
  },
  teardropSvgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default DeliveryCenterPin;
