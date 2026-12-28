import React, { useEffect } from "react";
import { View, Text, StyleSheet, Pressable, StatusBar } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { theme } from "../src/theme";

export default function NotFoundScreen() {
  const params = useLocalSearchParams<{ code?: string }>();

  useEffect(() => {
    if (params.code) {
      router.replace({ pathname: "/oauth2redirect", params: { code: params.code } });
      return;
    }
    const timer = setTimeout(() => {
      router.replace("/buyer");
    }, 1200);
    return () => clearTimeout(timer);
  }, [params.code]);

  return (
    <>
      <Stack.Screen options={{ title: "Page Not Found", headerShown: false }} />
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={theme.colors.background} />
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Ionicons name="compass-outline" size={32} color={theme.colors.primary} />
          </View>
          <Text style={styles.title}>Redirecting to Marketplace…</Text>
          <Text style={styles.subtitle}>Returning you safely to Artisan AI</Text>
          <Pressable
            style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
            onPress={() => router.replace("/buyer")}
          >
            <Text style={styles.buttonText}>Go to Marketplace</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    paddingVertical: 32,
    paddingHorizontal: 24,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.md,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    textAlign: "center",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 22,
  },
  button: {
    backgroundColor: theme.colors.primary,
    paddingVertical: 13,
    paddingHorizontal: 24,
    minHeight: 48,
    justifyContent: "center",
    borderRadius: 14,
    ...theme.shadows.sm,
  },
  buttonPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.98 }],
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14.5,
  },
});
