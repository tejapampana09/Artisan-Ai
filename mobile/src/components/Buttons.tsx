import React from "react";
import {
  Pressable,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";

interface ButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  iconPosition?: "left" | "right";
  style?: ViewStyle;
  textStyle?: TextStyle;
  size?: "sm" | "md" | "lg" | "small" | "medium" | "large";
}

export const PrimaryButton: React.FC<ButtonProps> = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  icon,
  iconPosition = "left",
  style,
  textStyle,
  size = "md"
}) => {
  const isInactive = disabled || loading;
  const isSm = size === "sm" || size === "small";
  const isLg = size === "lg" || size === "large";
  const paddingVertical = isSm ? 8 : isLg ? 16 : 12;
  const fontSize = isSm ? 13 : isLg ? 16 : 14;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.baseButton,
        styles.primaryButton,
        { paddingVertical },
        isInactive && styles.disabledButton,
        pressed && !isInactive && { opacity: theme.press.opacity, transform: [{ scale: theme.press.scale }] },
        style
      ]}
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color="#FFFFFF" size="small" />
      ) : (
        <>
          {icon && iconPosition === "left" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color="#FFFFFF"
              style={{ marginRight: 6 }}
            />
          )}
          <Text style={[styles.primaryText, { fontSize }, textStyle]}>
            {title}
          </Text>
          {icon && iconPosition === "right" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color="#FFFFFF"
              style={{ marginLeft: 6 }}
            />
          )}
        </>
      )}
    </Pressable>
  );
};

export const SecondaryButton: React.FC<ButtonProps> = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  icon,
  iconPosition = "left",
  style,
  textStyle,
  size = "md"
}) => {
  const isInactive = disabled || loading;
  const isSm = size === "sm" || size === "small";
  const isLg = size === "lg" || size === "large";
  const paddingVertical = isSm ? 8 : isLg ? 16 : 12;
  const fontSize = isSm ? 13 : isLg ? 16 : 14;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.baseButton,
        styles.secondaryButton,
        { paddingVertical },
        isInactive && styles.disabledButton,
        pressed && !isInactive && { opacity: theme.press.opacity, transform: [{ scale: theme.press.scale }] },
        style
      ]}
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color={theme.colors.primary} size="small" />
      ) : (
        <>
          {icon && iconPosition === "left" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color={theme.colors.primary}
              style={{ marginRight: 6 }}
            />
          )}
          <Text style={[styles.secondaryText, { fontSize }, textStyle]}>
            {title}
          </Text>
          {icon && iconPosition === "right" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color={theme.colors.primary}
              style={{ marginLeft: 6 }}
            />
          )}
        </>
      )}
    </Pressable>
  );
};

export const OutlineButton: React.FC<ButtonProps> = ({
  title,
  onPress,
  loading = false,
  disabled = false,
  icon,
  iconPosition = "left",
  style,
  textStyle,
  size = "md"
}) => {
  const isInactive = disabled || loading;
  const isSm = size === "sm" || size === "small";
  const isLg = size === "lg" || size === "large";
  const paddingVertical = isSm ? 8 : isLg ? 16 : 12;
  const fontSize = isSm ? 13 : isLg ? 16 : 14;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.baseButton,
        styles.outlineButton,
        { paddingVertical },
        isInactive && styles.disabledButton,
        pressed && !isInactive && { opacity: theme.press.opacity, transform: [{ scale: theme.press.scale }] },
        style
      ]}
      onPress={onPress}
      disabled={isInactive}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator color={theme.colors.ink} size="small" />
      ) : (
        <>
          {icon && iconPosition === "left" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color={theme.colors.ink}
              style={{ marginRight: 6 }}
            />
          )}
          <Text style={[styles.outlineText, { fontSize }, textStyle]}>
            {title}
          </Text>
          {icon && iconPosition === "right" && (
            <Ionicons
              name={icon}
              size={fontSize + 3}
              color={theme.colors.ink}
              style={{ marginLeft: 6 }}
            />
          )}
        </>
      )}
    </Pressable>
  );
};

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  size?: number;
  color?: string;
  backgroundColor?: string;
  style?: ViewStyle;
  badge?: number;
  accessibilityLabel?: string;
}

export const IconButton: React.FC<IconButtonProps> = ({
  icon,
  onPress,
  size = 20,
  color = theme.colors.ink,
  backgroundColor = theme.colors.surface,
  style,
  badge,
  accessibilityLabel
}) => {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor, width: size * 1.8, height: size * 1.8, borderRadius: (size * 1.8) / 2 },
        pressed && { opacity: theme.press.opacity, transform: [{ scale: theme.press.scale }] },
        style
      ]}
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <Ionicons name={icon} size={size} color={color} />
      {!!badge && badge > 0 && (
        <Text style={styles.iconBadge}>
          {badge > 9 ? "9+" : badge}
        </Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  baseButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.radius.lg,
    minHeight: 48
  },
  primaryButton: {
    backgroundColor: theme.colors.primary,
    ...theme.shadows.sm
  },
  primaryText: {
    flexShrink: 1,
    color: theme.colors.white,
    fontWeight: theme.typography.weights.bold,
    textAlign: "center"
  },
  secondaryButton: {
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderColor: theme.colors.primaryMuted
  },
  secondaryText: {
    flexShrink: 1,
    color: theme.colors.primary,
    fontWeight: theme.typography.weights.bold,
    textAlign: "center"
  },
  outlineButton: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border
  },
  outlineText: {
    color: theme.colors.ink,
    fontWeight: theme.typography.weights.semibold,
    textAlign: "center"
  },
  disabledButton: {
    opacity: 0.55
  },
  iconButton: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
    position: "relative",
    ...theme.shadows.sm
  },
  iconBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    backgroundColor: theme.colors.primary,
    color: theme.colors.white,
    fontSize: 9,
    fontWeight: theme.typography.weights.extrabold,
    paddingHorizontal: 4,
    minWidth: 16,
    height: 16,
    lineHeight: 14,
    textAlign: "center",
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: theme.colors.surface,
    overflow: "hidden"
  }
});
