import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ViewStyle } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";
import { subscribeNotifications, fetchNotifications } from "../notifications";

interface HeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightAction?: React.ReactNode | { icon: keyof typeof Ionicons.glyphMap; onPress: () => void };
  roleBadge?: "ARTISAN" | "BUYER";
  showNotificationBell?: boolean;
  style?: ViewStyle;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  rightAction,
  roleBadge,
  showNotificationBell = true,
  style
}) => {
  const [unreadNotifs, setUnreadNotifs] = useState(0);

  useEffect(() => {
    if (showNotificationBell) {
      fetchNotifications().catch(() => {});
      const unsub = subscribeNotifications((_, count) => {
        setUnreadNotifs(count);
      });
      return () => unsub();
    }
  }, [showNotificationBell]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(roleBadge === "ARTISAN" ? "/seller" : "/buyer");
    }
  };

  return (
    <View style={[styles.header, style]}>
      <View style={styles.left}>
        {showBack && (
          <Pressable
            style={styles.backBtn}
            onPress={handleBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color={theme.colors.ink} />
          </Pressable>
        )}
        <View style={styles.titleContainer}>
          {roleBadge && (
            <Text style={styles.kicker}>{roleBadge === "ARTISAN" ? "ARTISAN STUDIO" : "MARKETPLACE"}</Text>
          )}
          <Text style={styles.title} accessibilityRole="header" numberOfLines={2}>{title}</Text>
          {subtitle && (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.right}>
        {rightAction && (
          React.isValidElement(rightAction) ? (
            rightAction
          ) : (
            <Pressable
              style={styles.backBtn}
              onPress={(rightAction as any).onPress}
              hitSlop={8}
            >
              <Ionicons
                name={(rightAction as any).icon}
                size={18}
                color={theme.colors.ink}
              />
            </Pressable>
          )
        )}

        {showNotificationBell && (
          <Pressable
            style={styles.bellBtn}
            onPress={() => router.push("/notifications")}
            hitSlop={8}
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={20} color={theme.colors.ink} />
            {unreadNotifs > 0 && (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>
                  {unreadNotifs > 99 ? "99+" : unreadNotifs}
                </Text>
              </View>
            )}
          </Pressable>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14,
    backgroundColor: theme.colors.bg, gap: 8,
  },
  left: { flexDirection: "row", flex: 1, alignItems: "center", gap: 10 },
  backBtn: {
    width: 42, height: 42, borderRadius: 16, backgroundColor: theme.colors.surface,
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.colors.border,
  },
  titleContainer: { flex: 1 },
  kicker: { ...theme.typography.eyebrow, color: theme.colors.primary, fontSize: 10, marginBottom: 3 },
  title: { ...theme.typography.display, fontSize: 23, color: theme.colors.forest },
  subtitle: { color: theme.colors.inkMuted, fontSize: 12, marginTop: 3, lineHeight: 17 },
  right: { flexDirection: "row", alignItems: "center", gap: 6 },
  bellBtn: {
    width: 42, height: 42, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: theme.colors.primaryLight,
  },
  notifBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: theme.colors.primary,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: theme.colors.bg
  },
  notifBadgeText: {
    color: theme.colors.white,
    fontSize: 9,
    fontWeight: theme.typography.weights.extrabold
  }
});
