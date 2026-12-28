import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Image,
  StatusBar,
  Modal
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { saveSession } from "../src/storage";
import { theme } from "../src/theme";

WebBrowser.maybeCompleteAuthSession();

const ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  "";
const WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  "";


let cachedNativeAuth: { GoogleSignin: any; statusCodes: any } | null | undefined = undefined;

function getNativeGoogleSignin(): { GoogleSignin: any; statusCodes: any } | null {
  if (cachedNativeAuth !== undefined) {
    return cachedNativeAuth;
  }
  try {
    const { TurboModuleRegistry, NativeModules } = require("react-native");
    const isAvailable =
      (TurboModuleRegistry?.get && TurboModuleRegistry.get("RNGoogleSignin")) ||
      NativeModules?.RNGoogleSignin;

    if (!isAvailable) {
      cachedNativeAuth = null;
      return null;
    }

    const module = require("@react-native-google-signin/google-signin");
    if (module?.GoogleSignin) {
      module.GoogleSignin.configure({
        webClientId: WEB_CLIENT_ID,
        scopes: ["openid", "profile", "email"],
      });
      cachedNativeAuth = {
        GoogleSignin: module.GoogleSignin,
        statusCodes: module.statusCodes || {},
      };
      return cachedNativeAuth;
    }
  } catch {
    // Module not registered or running in Expo Go
  }
  cachedNativeAuth = null;
  return null;
}

export default function Login() {
  const params = useLocalSearchParams<{ role?: string; redirect?: string }>();
  const [activeRole, setActiveRole] = useState<"seller" | "buyer">(
    params.role === "seller" ? "seller" : "buyer"
  );
  const isSeller = activeRole === "seller";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSellerAuth = async () => {
    setErrorMessage("");
    if (!email.trim() || !password) {
      setErrorMessage("Please enter your artisan email/phone and password.");
      return;
    }

    setBusy(true);
    try {
      const data = await api.loginSeller(email.trim(), password);
      if (!data?.access_token) {
        throw new Error("No access token returned by server.");
      }

      await saveSession(data.access_token, "STUDIO", data.user);
      router.replace("/seller");
    } catch (err: any) {
      setErrorMessage(
        err?.detail || err?.message || "Sign-in failed. Please check your credentials."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage("");
    const nativeAuth = getNativeGoogleSignin();
    if (nativeAuth) {
      // --- 1. NATIVE GOOGLE PLAY SERVICES (Standalone APK) ---
      setGoogleBusy(true);
      try {
        await nativeAuth.GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        // Force account chooser prompt by signing out any cached Google session
        await nativeAuth.GoogleSignin.signOut().catch(() => {});
        const result = await nativeAuth.GoogleSignin.signIn();

        if (result.type !== "success" || !result.data?.idToken) {
          return;
        }

        const data = await api.googleLoginBuyer({ token: result.data.idToken });
        if (!data?.access_token) {
          throw new Error("Server could not verify Google account.");
        }

        await saveSession(data.access_token, "MARKETPLACE", data.user);
        router.replace(params.redirect ? (params.redirect as any) : "/buyer");
        return;
      } catch (err: any) {
        if (
          err?.code === "SIGN_IN_CANCELLED" ||
          err?.code === "ERR_REQUEST_CANCELED" ||
          err?.message?.includes("cancelled") ||
          err?.message?.includes("dismissed")
        ) {
          return;
        }
        setErrorMessage(
          err?.message ||
            "Google sign-in failed. Verify this app's package name and SHA-1 in Google Cloud Console."
        );
      } finally {
        setGoogleBusy(false);
      }
      return;
    }

    setErrorMessage(
      "Google sign-in requires an installed Android build with Google Play Services. Please use email/password to sign in."
    );
  };

  const handleGuestExplore = async () => {
    await saveSession("guest_buyer_token", "MARKETPLACE", {
      name: "Guest Explorer",
      email: "guest@artisanai.in",
      role: "BUYER"
    });
    router.replace("/buyer");
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.background} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top Nav */}
          <View style={styles.topNav}>
            <Pressable
              style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else if (params.redirect) {
                  router.replace(params.redirect as any);
                } else {
                  router.replace("/buyer");
                }
              }}
              hitSlop={10}
              accessibilityLabel="Close sign in"
            >
              <Ionicons name="close" size={20} color={theme.colors.ink} />
            </Pressable>
            <View style={styles.brandRow}>
              <Image
                source={require("../assets/clean-logo-mark.png")}
                style={styles.logo}
                resizeMode="contain"
              />
              <Text style={styles.brandName}>ARTISAN AI</Text>
            </View>
            <View style={{ width: 40 }} />
          </View>

          {/* Role Switcher Tabs */}
          <View style={styles.tabContainer}>
            <Pressable
              style={({ pressed }) => [
                styles.tab,
                !isSeller && styles.tabActive,
                pressed && { opacity: 0.85 }
              ]}
              onPress={() => {
                setActiveRole("buyer");
                setErrorMessage("");
              }}
            >
              <Ionicons
                name="bag-handle-outline"
                size={16}
                color={!isSeller ? theme.colors.primary : theme.colors.inkMuted}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.tabText, !isSeller && styles.tabTextActive]}>
                Customer Sign In
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.tab,
                isSeller && styles.tabActive,
                pressed && { opacity: 0.85 }
              ]}
              onPress={() => {
                setActiveRole("seller");
                setErrorMessage("");
              }}
            >
              <Ionicons
                name="storefront-outline"
                size={16}
                color={isSeller ? theme.colors.primary : theme.colors.inkMuted}
                style={{ marginRight: 6 }}
              />
              <Text style={[styles.tabText, isSeller && styles.tabTextActive]}>
                Artisan Studio
              </Text>
            </Pressable>
          </View>

          {/* Header */}
          <View style={styles.headerCard}>
            <View style={styles.headerBadge}>
              <Ionicons
                name={isSeller ? "color-palette-outline" : "bag-check-outline"}
                size={13}
                color={theme.colors.primary}
                style={{ marginRight: 5 }}
              />
              <Text style={styles.headerBadgeText}>
                {isSeller ? "SELLER STUDIO PORTAL" : "CUSTOMER SIGN IN"}
              </Text>
            </View>
            <Text style={styles.headerTitle}>
              {isSeller ? "Seller Studio Login" : "Welcome to Artisan AI"}
            </Text>
            <Text style={styles.headerSub}>
              {isSeller
                ? "Official access portal for verified master artisans, heritage craft clusters, and weaver cooperatives."
                : "Shop authentic Indian handicrafts directly from master artisans with zero middleman markups."}
            </Text>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={18} color={theme.colors.danger} style={{ marginRight: 8 }} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Customer View */}
          {!isSeller ? (
            <View style={styles.card}>
              <Pressable
                style={({ pressed }) => [styles.googleBtn, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
                onPress={handleGoogleLogin}
                disabled={googleBusy}
              >
                {googleBusy ? (
                  <View style={styles.rowCenter}>
                    <ActivityIndicator color="#EA4335" size="small" style={{ marginRight: 10 }} />
                    <Text style={styles.googleBtnText}>Signing in with Google…</Text>
                  </View>
                ) : (
                  <View style={styles.rowCenter}>
                    <AntDesign name="google" size={20} color="#EA4335" style={{ marginRight: 10 }} />
                    <Text style={styles.googleBtnText}>
                      Continue with Google
                    </Text>
                  </View>
                )}
              </Pressable>
              <Text style={styles.googleHelper}>
                1-Click Instant Sign In • No password required
              </Text>

              {/* Mobile OTP Coming Soon */}
              <View style={styles.otpBox}>
                <View style={styles.otpIconBox}>
                  <Ionicons name="phone-portrait-outline" size={18} color={theme.colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.otpHeaderRow}>
                    <Text style={styles.otpTitle}>Mobile OTP Sign-In</Text>
                    <View style={styles.comingSoonTag}>
                      <Text style={styles.comingSoonText}>Coming Soon</Text>
                    </View>
                  </View>
                  <Text style={styles.otpDesc}>
                    Direct phone number + OTP login is arriving soon. In the meantime, please sign in with 1-click Google or explore directly.
                  </Text>
                </View>
              </View>

              {/* Direct Guest Explore */}
              <Pressable
                style={({ pressed }) => [styles.guestBtn, pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] }]}
                onPress={handleGuestExplore}
              >
                <Ionicons name="sparkles" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.guestBtnText}>Explore Marketplace Directly</Text>
              </Pressable>

              {/* Customer Account Perks */}
              <View style={styles.perksBox}>
                <Text style={styles.perksTitle}>CUSTOMER ACCOUNT PERKS</Text>
                <View style={styles.perkRow}>
                  <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} style={{ marginRight: 8 }} />
                  <Text style={styles.perkText}>Real-time tracking of handloom & craft orders</Text>
                </View>
                <View style={styles.perkRow}>
                  <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} style={{ marginRight: 8 }} />
                  <Text style={styles.perkText}>Direct WhatsApp & voice enquiries to verified artisans</Text>
                </View>
                <View style={styles.perkRow}>
                  <Ionicons name="checkmark-circle" size={16} color={theme.colors.success} style={{ marginRight: 8 }} />
                  <Text style={styles.perkText}>Secure UPI, Card & Cash on Delivery checkout</Text>
                </View>
              </View>

              <Pressable
                onPress={() => {
                  setActiveRole("seller");
                  setErrorMessage("");
                }}
                style={({ pressed }) => [styles.switchLink, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.switchLinkText}>
                  Are you an artisan seller? <Text style={{ color: theme.colors.primary, fontWeight: "800" }}>Switch to Artisan Studio</Text>
                </Text>
              </Pressable>
            </View>
          ) : (
            /* Artisan Studio View */
            <View style={styles.card}>
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Artisan Email or Phone</Text>
                <View style={styles.inputWrapper}>
                  <Ionicons name="mail-outline" size={18} color={theme.colors.inkMuted} style={{ marginRight: 10 }} />
                  <TextInput
                    style={styles.inputField}
                    placeholder="artisan@domain.in or phone"
                    placeholderTextColor={theme.colors.inkLight}
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                  />
                </View>
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Password</Text>
                <View style={styles.inputWrapper}>
                  <Ionicons name="lock-closed-outline" size={18} color={theme.colors.inkMuted} style={{ marginRight: 10 }} />
                  <TextInput
                    style={styles.inputField}
                    placeholder="Enter your password"
                    placeholderTextColor={theme.colors.inkLight}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                  />
                  <Pressable onPress={() => setShowPassword(!showPassword)} hitSlop={8}>
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={19}
                      color={theme.colors.inkMuted}
                    />
                  </Pressable>
                </View>
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.submitBtn,
                  busy && { opacity: 0.7 },
                  pressed && !busy && { opacity: 0.9, transform: [{ scale: 0.99 }] }
                ]}
                onPress={handleSellerAuth}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.submitBtnText}>Enter Artisan Studio</Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  setActiveRole("buyer");
                  setErrorMessage("");
                }}
                style={({ pressed }) => [styles.switchLink, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.switchLinkText}>
                  Shopping as a customer? <Text style={{ color: theme.colors.primary, fontWeight: "800" }}>Switch to Customer Login</Text>
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.background
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40
  },
  topNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center"
  },
  logo: {
    width: 28,
    height: 28,
    marginRight: 8
  },
  brandName: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 2,
    color: theme.colors.primary
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceMuted,
    padding: 4,
    borderRadius: 16,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: 12
  },
  tabActive: {
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm
  },
  tabText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.inkMuted
  },
  tabTextActive: {
    color: theme.colors.ink
  },
  headerCard: {
    marginBottom: 20
  },
  headerBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
    marginBottom: 10
  },
  headerBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.9
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.4,
    marginBottom: 6
  },
  headerSub: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 20
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.dangerLight,
    padding: 13,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.dangerMuted
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.danger,
    fontWeight: "600"
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.md
  },
  googleBtn: {
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 14,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs
  },
  rowCenter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center"
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.ink
  },
  googleHelper: {
    textAlign: "center",
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 8,
    marginBottom: 16
  },
  otpBox: {
    flexDirection: "row",
    backgroundColor: theme.colors.cream,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 16
  },
  otpIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10
  },
  otpHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 4
  },
  otpTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink
  },
  comingSoonTag: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.full
  },
  comingSoonText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.colors.primary
  },
  otpDesc: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    lineHeight: 17
  },
  guestBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 14,
    marginBottom: 18,
    ...theme.shadows.sm
  },
  guestBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800"
  },
  perksBox: {
    backgroundColor: theme.colors.cream,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 14
  },
  perksTitle: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.9,
    color: theme.colors.inkMuted,
    marginBottom: 10
  },
  perkRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8
  },
  perkText: {
    fontSize: 12.5,
    color: theme.colors.ink,
    flex: 1,
    lineHeight: 18
  },
  switchLink: {
    alignItems: "center",
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: "center"
  },
  switchLinkText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    textAlign: "center"
  },
  inputGroup: {
    marginBottom: 14
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
    marginBottom: 6
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.cream,
    borderRadius: 14,
    paddingHorizontal: 14,
    minHeight: 50,
    borderWidth: 1,
    borderColor: theme.colors.border
  },
  inputField: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14.5,
    color: theme.colors.ink
  },
  submitBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    marginBottom: 12,
    ...theme.shadows.sm
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800"
  }
});
