import React from "react";
import { ImageBackground, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";

const { colors: c, typography } = theme;
const SELLER_MOTIF = require("../../assets/seller-hero-motif.jpg");
const BUYER_BANNER = require("../../assets/buyer-hero-banner.jpg");

// Kept as a no-op export in case any older import references Flower.
export function Flower({ size = 38, color = c.gold }: { size?: number; color?: string }) {
  return null;
}

interface Props {
  studio?: boolean;
  eyebrow: string;
  title: string;
  action: string;
  onPress: () => void;
}

/** Full-bleed terracotta editorial banner using the bespoke Artisan AI craft artwork. */
export function CraftBanner({ studio, eyebrow, title, action, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.outer, pressed && { opacity: 0.93, transform: [{ scale: 0.99 }] }]}
    >
      <ImageBackground
        source={studio ? SELLER_MOTIF : BUYER_BANNER}
        style={styles.banner}
        imageStyle={styles.bannerImage}
        resizeMode="cover"
      >
        <View style={[styles.scrim, studio && styles.scrimStudio]}>
          <View style={styles.pill}>
            <Ionicons name={studio ? "mic-outline" : "map-outline"} color={c.white} size={13} />
            <Text style={styles.eyebrow} numberOfLines={1}>{eyebrow}</Text>
          </View>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <View style={styles.link}>
            <Text style={styles.action}>{action}</Text>
            <Ionicons name="arrow-forward" size={16} color={c.primary} />
          </View>
        </View>
      </ImageBackground>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: c.primary,
    shadowColor: "#4A2210",
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  banner: {
    width: "100%",
    minHeight: 164,
    justifyContent: "center",
  },
  bannerImage: {
    borderRadius: 22,
  },
  scrim: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 10,
    backgroundColor: "rgba(62, 26, 12, 0.42)",
    paddingRight: "30%",
  },
  scrimStudio: {
    backgroundColor: "rgba(92, 34, 14, 0.24)",
    paddingRight: "24%",
  },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.28)",
  },
  eyebrow: {
    ...typography.eyebrow,
    fontSize: 10.5,
    letterSpacing: 1.1,
    color: c.white,
    flexShrink: 1,
  },
  title: {
    ...typography.display,
    color: c.white,
    fontSize: 25,
    lineHeight: 30,
  },
  link: {
    minHeight: 38,
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 7,
    paddingVertical: 8,
    paddingHorizontal: 15,
    alignItems: "center",
    borderRadius: 999,
    backgroundColor: c.white,
    marginTop: 2,
  },
  action: {
    fontWeight: "800",
    color: c.primary,
    fontSize: 13,
    flexShrink: 1,
  },
});

