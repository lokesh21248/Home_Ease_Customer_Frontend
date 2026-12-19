import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

const Target = Animated.createAnimatedComponent(Pressable);
type Props = Omit<PressableProps, 'style' | 'children'> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scale?: number;
};

export function Tap({ children, style, disabled, scale = 0.96, onPressIn, onPressOut, ...props }: Props) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (disabled) value.setValue(0);
    return () => value.stopAnimation();
  }, [value, disabled]);

  const respond = (down: boolean) => {
    if (reduced) return value.setValue(down ? 1 : 0);
    const config = { toValue: down ? 1 : 0, useNativeDriver: Platform.OS !== 'web', isInteraction: false };
    const animation = down
      ? Animated.timing(value, { ...config, duration: 85, easing: Easing.out(Easing.quad) })
      : Animated.spring(value, { ...config, mass: 0.65, stiffness: 340, damping: 24 });
    animation.start();
  };

  return (
    <Target accessibilityRole="button" {...props} disabled={disabled}
      onPressIn={event => { respond(true); onPressIn?.(event); }}
      onPressOut={event => { respond(false); onPressOut?.(event); }}
      style={[style, {
        transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, reduced ? 1 : scale] }) }],
        opacity: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] }),
      }]}>
      {children}
    </Target>
  );
}

export function Appear({ children, style }: React.PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { value.setValue(1); return; }
    const animation = Animated.timing(value, {
      toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [reduced, value]);
  return (
    <Animated.View style={[style, { opacity: value,
      transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}
