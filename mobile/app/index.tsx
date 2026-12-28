import React, { useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Easing,
  StatusBar,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { canOpenStudio } from "../src/sessionPolicy";
import { getSession } from "../src/storage";
import { Flower } from "../src/components/CraftBanner";
import { theme } from "../src/theme";

export default function Index() {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.9)).current;
  const nameOpacity = useRef(new Animated.Value(0)).current;
  const nameTranslateY = useRef(new Animated.Value(10)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const navigatingRef = useRef(false);

  const proceedToApp = async () => {
    if (navigatingRef.current) return;
    navigatingRef.current = true;

    let target = "/buyer";
    try {
      const session = await getSession();
      if (session.domain === "STUDIO" && canOpenStudio(session.token, session.user?.role)) {
        target = "/seller";
      }
    } catch {
      // default to buyer
    }

    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start(() => {
      router.replace(target as any);
    });
  };

  useEffect(() => {
    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 560,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 7,
          tension: 42,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(nameOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(nameTranslateY, {
          toValue: 0,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();

    const timer = setTimeout(() => {
      void proceedToApp();
    }, 1450);

    return () => clearTimeout(timer);
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={theme.colors.forest} />
      <Animated.View style={[styles.flex, { opacity: screenOpacity }]}>
        <Pressable style={styles.container} onPress={() => void proceedToApp()}>
          <View style={styles.seal}>
          <Animated.Image
            source={require("../assets/clean-logo-mark.png")}
            style={[
              styles.logo,
              {
                opacity: logoOpacity,
                transform: [{ scale: logoScale }],
              },
            ]}
            resizeMode="contain"
          />
          </View>

          <Animated.View
            style={{
              opacity: nameOpacity,
              transform: [{ translateY: nameTranslateY }],
            }}
          >
            <Text style={styles.brandTitle}>
              Artisan <Text style={styles.accentAi}>AI</Text>
            </Text>
            <View style={styles.detail}><View style={styles.dash} /><Flower size={20} /><View style={styles.dash} /></View>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.forest,
  },
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.forest,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  seal: { backgroundColor: theme.colors.bg, padding: 22, paddingTop: 26, borderTopLeftRadius: 78, borderTopRightRadius: 78, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, marginBottom: 20 },
  logo: { width: 94, height: 94 },
  brandTitle: { ...theme.typography.display, color: theme.colors.white, fontSize: 36 },
  accentAi: { color: theme.colors.gold },
  detail: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 16 },
  dash: { height: 1, width: 42, backgroundColor: theme.colors.gold },
});
