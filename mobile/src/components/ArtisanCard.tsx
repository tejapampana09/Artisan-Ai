import React from "react";
import { View, Text, StyleSheet, Image, Pressable, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";

interface ArtisanCardProps {
  artisan: {
    id?: number;
    name?: string;
    craft?: string;
    location?: string;
    avatar_url?: string;
    average_rating?: number;
    experience_years?: number;
    verification_status?: string;
    bio?: string;
  };
  onPress?: () => void;
  style?: ViewStyle;
}

export const ArtisanCard: React.FC<ArtisanCardProps> = ({
  artisan,
  onPress,
  style
}) => {
  const name = artisan.name || "Master Artisan";
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "A";
  const hasRasterAvatar = !!artisan.avatar_url && !artisan.avatar_url.toLowerCase().includes(".svg");

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && !!onPress && { opacity: theme.press.opacity, transform: [{ scale: 0.99 }] },
        style
      ]}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.topRow}>
        {hasRasterAvatar ? (
          <Image
            source={{ uri: artisan.avatar_url }}
            style={styles.avatar}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitials}>{initials}</Text>
          </View>
        )}
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {artisan.verification_status && (
              <Ionicons
                name="checkmark-circle"
                size={16}
                color={theme.colors.success}
                style={{ marginLeft: 4 }}
              />
            )}
          </View>
          <Text style={styles.craft} numberOfLines={1}>
            {artisan.craft || "Traditional Handcrafts"} • {artisan.location || "India"}
          </Text>
          <View style={styles.metricsRow}>
            {typeof artisan.average_rating === "number" && (
              <View style={styles.metricPill}>
                <Ionicons name="star" size={12} color={theme.colors.accent} style={{ marginRight: 3 }} />
                <Text style={styles.metricText}>{artisan.average_rating}</Text>
              </View>
            )}
            {typeof artisan.experience_years === "number" && (
              <View style={styles.metricPill}>
                <Ionicons name="ribbon-outline" size={12} color={theme.colors.primary} style={{ marginRight: 3 }} />
                <Text style={styles.metricText}>{artisan.experience_years} yrs craft</Text>
              </View>
            )}
          </View>
        </View>
      </View>
      {artisan.bio && (
        <Text style={styles.bio} numberOfLines={2}>
          "{artisan.bio}"
        </Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center"
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.surfaceMuted,
    borderWidth: 2,
    borderColor: theme.colors.primaryLight
  },
  avatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1.5,
    borderColor: theme.colors.primaryMuted,
    alignItems: "center",
    justifyContent: "center"
  },
  avatarInitials: {
    fontSize: 18,
    fontWeight: theme.typography.weights.extrabold,
    color: theme.colors.primary
  },
  info: {
    flex: 1,
    marginLeft: theme.spacing.md
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center"
  },
  name: {
    flexShrink: 1,
    fontSize: theme.typography.sizes.base,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.ink
  },
  craft: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.inkMuted,
    marginTop: 2
  },
  metricsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 6
  },
  metricPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full
  },
  metricText: {
    fontSize: 11,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.ink
  },
  bio: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.inkMuted,
    fontStyle: "italic",
    marginTop: theme.spacing.sm,
    lineHeight: 17
  }
});
