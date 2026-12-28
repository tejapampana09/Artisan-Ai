import React from "react";
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";

const { colors: c, typography } = theme;

// A block-print flower drawn with native views. It stays sharp on all densities.
export function Flower({ size = 38, color = c.gold }: { size?: number; color?: string }) {
  return (
    <View pointerEvents="none" accessible={false} style={{ width: size, height: size }}>
      {Array.from({ length: 8 }, (_, i) => (
        <View key={i} style={[StyleSheet.absoluteFill, styles.axis, { transform: [{ rotate: `${i * 45}deg` }] }]}>
          <View style={{ height: "40%", width: "18%", backgroundColor: color, borderRadius: size }} />
        </View>
      ))}
      <View style={[styles.center, { borderRadius: size, backgroundColor: color }]} />
    </View>
  );
}

interface Props {
  studio?: boolean;
  eyebrow: string;
  title: string;
  action: string;
  onPress: () => void;
}

/** A photograph in a double arch, with a separate text column for long translations. */
export function CraftBanner({ studio, eyebrow, title, action, onPress }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 370;
  const stacked = width < 310 || fontScale > 1.35;
  const photoWidth = Math.min(166, Math.round(width * (narrow ? 0.29 : 0.32)));
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.banner, pressed && { opacity: 0.9 }]}>
      <View style={styles.copy}>
        <View style={styles.line}>
          <Ionicons name={studio ? "mic" : "map-outline"} color={c.gold} size={15} />
          <Text style={styles.eyebrow}>{eyebrow}</Text>
        </View>
        <Text style={[styles.title, narrow && { fontSize: 23 }]}>{title}</Text>
        <View style={styles.link}>
          <Text style={styles.action}>{action}</Text>
          <Ionicons name="arrow-forward" size={17} color={c.forest} />
        </View>
      </View>
      {!stacked && (
        <View style={[styles.arch, { width: photoWidth, height: photoWidth * 1.3 }]}>
          <View style={styles.frame}>
            <Image
              source={studio ? require("../../assets/login-hero-craft.jpg") : require("../../assets/buyer-hero-banner.jpg")}
              style={[styles.image, studio ? { width: "125%", alignSelf: "center" } : { width: "180%", alignSelf: "flex-end" }]}
              resizeMode="cover"
            />
          </View>
          <View style={styles.flower}><Flower size={narrow ? 32 : 42} /></View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  axis: { alignItems: "center" },
  center: { position: "absolute", width: "14%", height: "14%", top: "43%", left: "43%" },
  banner: {
    backgroundColor: c.forest, borderRadius: 24, overflow: "hidden",
    flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16,
  },
  copy: { flex: 1, paddingVertical: 20, gap: 12 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: { ...typography.eyebrow, fontSize: 10.5, letterSpacing: 1.15, color: c.gold, flexShrink: 1 },
  title: { ...typography.display, color: c.white, fontSize: 27 },
  link: {
    minHeight: 40, alignSelf: "flex-start", flexDirection: "row", gap: 8, paddingVertical: 8,
    alignItems: "center", borderRadius: 20, backgroundColor: c.gold, paddingHorizontal: 14,
  },
  action: { fontWeight: "800", color: c.forest, fontSize: 13, flexShrink: 1 },
  arch: {
    alignSelf: "flex-end", marginTop: 20, borderWidth: 1, borderBottomWidth: 0, padding: 5, paddingBottom: 0,
    borderColor: c.gold, borderTopLeftRadius: 120, borderTopRightRadius: 120,
  },
  frame: { flex: 1, overflow: "hidden", borderTopLeftRadius: 119, borderTopRightRadius: 119, backgroundColor: c.primary },
  image: { height: "100%" },
  flower: { position: "absolute", bottom: 10, left: -14, padding: 4, backgroundColor: c.forest, borderRadius: 32 },
});
