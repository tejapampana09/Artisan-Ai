import React, { useEffect, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View, ViewStyle } from "react-native";
import { usePathname } from "expo-router";
import { theme } from "../theme";

export interface ArtisanLogoLoaderProps {
  size?: number;
  fullscreen?: boolean;
  overlay?: boolean;
  backgroundColor?: string;
  style?: ViewStyle;
}

const LOGO_SOURCE = require("../../assets/clean-logo-mark.png");

/**
 * Minimal bare Artisan logo loader — no text, no brand name, no container box.
 * Softly breathes in opacity and scale while content loads.
 */
export const ArtisanLogoLoader: React.FC<ArtisanLogoLoaderProps> = ({
  size = 64,
  fullscreen = false,
  overlay = false,
  backgroundColor = theme.colors.bg,
  style,
}) => {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const opacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.42, 1],
  });

  const scale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.92, 1.04],
  });

  const logo = (
    <Animated.View style={{ opacity, transform: [{ scale }] }}>
      <Image
        source={LOGO_SOURCE}
        style={{ width: size, height: size }}
        resizeMode="contain"
      />
    </Animated.View>
  );

  if (overlay) {
    return (
      <View style={[styles.overlay, { backgroundColor }, style]}>
        {logo}
      </View>
    );
  }

  if (fullscreen) {
    return (
      <View style={[styles.fullscreen, { backgroundColor }, style]}>
        {logo}
      </View>
    );
  }

  return <View style={[styles.inline, style]}>{logo}</View>;
};

/**
 * Brief non-blocking bare-logo fade displayed whenever the active route changes.
 * Skips the initial launch splash route so index.tsx owns the opening animation.
 */
export const RouteLogoTransition: React.FC = () => {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;

    // Skip very first mount and leaving the launch splash route
    if (prev === null || prev === "/" || pathname === "/") {
      return;
    }

    if (prev === pathname) return;

    animRef.current?.stop();
    opacity.setValue(0.94);
    scale.setValue(0.94);

    animRef.current = Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.94,
          duration: 140,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1.04,
          duration: 160,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.98,
          duration: 220,
          useNativeDriver: true,
        }),
      ]),
    ]);

    animRef.current.start();

    return () => {
      animRef.current?.stop();
    };
  }, [pathname, opacity, scale]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.transitionOverlay,
        { opacity },
      ]}
    >
      <Animated.Image
        source={LOGO_SOURCE}
        style={[styles.transitionLogo, { transform: [{ scale }] }]}
        resizeMode="contain"
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  fullscreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 900,
  },
  inline: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 20,
  },
  transitionOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.bg,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
  },
  transitionLogo: {
    width: 68,
    height: 68,
  },
});
