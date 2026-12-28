import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  TextInputProps,
  ViewStyle
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../theme";

interface InputProps extends TextInputProps {
  label: string;
  error?: string;
  helperText?: string;
  containerStyle?: ViewStyle;
  isPassword?: boolean;
}

export const Input: React.FC<InputProps> = ({
  label,
  error,
  helperText,
  containerStyle,
  isPassword = false,
  onFocus,
  onBlur,
  editable = true,
  ...rest
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  return (
    <View style={[styles.container, containerStyle]}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputContainer,
          rest.multiline && styles.multilineContainer,
          isFocused && styles.focused,
          !editable && styles.disabledInput,
          !!error && styles.errorInput
        ]}
      >
        <TextInput
          style={[styles.input, rest.multiline && styles.multilineInput]}
          placeholderTextColor={theme.colors.inkSubtle}
          secureTextEntry={isPassword && !showPassword}
          editable={editable}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {isPassword && (
          <Pressable
            onPress={() => setShowPassword(!showPassword)}
            style={styles.eyeBtn}
            hitSlop={8}
          >
            <Ionicons
              name={showPassword ? "eye-off-outline" : "eye-outline"}
              size={20}
              color={theme.colors.inkMuted}
            />
          </Pressable>
        )}
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: theme.spacing.md
  },
  label: {
    fontSize: theme.typography.sizes.xs,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 6
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    minHeight: 48
  },
  multilineContainer: {
    alignItems: "flex-start"
  },
  focused: {
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm
  },
  disabledInput: {
    opacity: 0.65,
    backgroundColor: theme.colors.surfaceMuted
  },
  errorInput: {
    borderWidth: 1.5,
    borderColor: theme.colors.danger
  },
  input: {
    flex: 1,
    fontSize: theme.typography.sizes.base,
    color: theme.colors.ink,
    paddingVertical: 11
  },
  multilineInput: {
    minHeight: 84,
    textAlignVertical: "top"
  },
  eyeBtn: {
    padding: 4
  },
  errorText: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.danger,
    marginTop: 4,
    fontWeight: theme.typography.weights.medium
  },
  helperText: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.inkSubtle,
    marginTop: 4
  }
});
