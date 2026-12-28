import React, { useEffect, useRef } from "react";
import { View, StyleSheet, Animated, ViewStyle } from "react-native";
import { theme } from "../theme";

interface SkeletonProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: ViewStyle;
}

export const SkeletonBox: React.FC<SkeletonProps> = ({
  width = "100%",
  height = 20,
  borderRadius = theme.radius.sm,
  style
}) => {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.7,
          duration: 800,
          useNativeDriver: true
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true
        })
      ])
    );
    loop.start();
    return () => loop.stop();
  }, []);

  return (
    <Animated.View
      style={[
        styles.box,
        {
          width: width as any,
          height,
          borderRadius,
          opacity
        },
        style
      ]}
    />
  );
};

export const LoadingSkeleton = SkeletonBox;

export const ProductCardSkeleton: React.FC = () => {
  return (
    <View style={styles.cardSkeleton}>
      <SkeletonBox height={160} borderRadius={0} />
      <View style={styles.cardSkeletonBody}>
        <SkeletonBox width="55%" height={10} borderRadius={5} />
        <SkeletonBox width="90%" height={14} borderRadius={6} />
        <SkeletonBox width="45%" height={14} borderRadius={6} />
        <SkeletonBox width="100%" height={34} borderRadius={10} style={{ marginTop: 6 }} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    backgroundColor: "#EFE7DD"
  },
  cardSkeleton: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  cardSkeletonBody: {
    padding: 12,
    gap: 7
  }
});
