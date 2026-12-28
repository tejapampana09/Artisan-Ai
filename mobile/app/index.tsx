import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Image,
  Animated,
  StatusBar,
  Pressable
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { getSession } from "../src/storage";
import { theme } from "../src/theme";

export default function Index() {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 6,
        tension: 40,
        useNativeDriver: true,
      })
    ]).start();

    const timer = setTimeout(async () => {
      proceedToApp();
    }, 1400);

    return () => clearTimeout(timer);
  }, []);

  const proceedToApp = async () => {
    try {
      const session = await getSession();
      if (session.token && session.domain === "STUDIO") {
        router.replace("/seller");
        return;
      }
    } catch {
      // ignore
    }
    router.replace("/buyer");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.background} />
      <Pressable style={styles.container} onPress={proceedToApp}>
        <Animated.View
          style={[
            styles.splashBox,
            {
              opacity: fadeAnim,
              transform: [{ scale: scaleAnim }]
            }
          ]}
        >
          <View style={styles.logoContainer}>
            <Image
              source={require("../assets/clean-logo-mark.png")}
              style={styles.logo}
              resizeMode="contain"
            />
          </View>

          <View style={styles.textContainer}>
            <Text style={styles.brandTitle}>
              Artisan <Text style={styles.accentAi}>AI</Text>
            </Text>
            <Text style={styles.brandTagline}>
              RURAL CRAFT COMMERCE & INTELLIGENCE
            </Text>
          </View>
        </Animated.View>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24
  },
  splashBox: {
    alignItems: "center",
    justifyContent: "center"
  },
  logoContainer: {
    width: 112,
    height: 112,
    borderRadius: 32,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    marginBottom: 22,
    ...theme.shadows.md
  },
  logo: {
    width: "100%",
    height: "100%"
  },
  textContainer: {
    alignItems: "center",
    justifyContent: "center"
  },
  brandTitle: {
    fontSize: 34,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.6,
    marginBottom: 8
  },
  accentAi: {
    color: theme.colors.primary
  },
  brandTagline: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    letterSpacing: 2,
    textTransform: "uppercase",
    textAlign: "center"
  }
});
