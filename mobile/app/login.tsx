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
  ImageBackground,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { saveSession } from "../src/storage";
import { theme } from "../src/theme";

WebBrowser.maybeCompleteAuthSession();

const LOGIN_HERO = require("../assets/login-hero-craft.jpg");

const WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  "";

let cachedNativeAuth:
  | { GoogleSignin: any; statusCodes: any }
  | null
  | undefined = undefined;

function getNativeGoogleSignin(): {
  GoogleSignin: any;
  statusCodes: any;
} | null {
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
        err?.detail ||
          err?.message ||
          "Sign-in failed. Please check your credentials."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage("");
    const nativeAuth = getNativeGoogleSignin();
    if (nativeAuth) {
      setGoogleBusy(true);
      try {
        await nativeAuth.GoogleSignin.hasPlayServices({
          showPlayServicesUpdateDialog: true,
        });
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
      role: "BUYER",
    });
    router.replace("/buyer");
  };

  return (
    <View style={styles.root}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* Full-Bleed Editorial Workshop Hero */}
          <ImageBackground
            source={LOGIN_HERO}
            style={styles.heroImg}
            resizeMode="cover"
          >
            <View style={styles.heroOverlay}>
              <SafeAreaView edges={["top"]} style={styles.heroTopBar}>
                <Pressable
                  style={({ pressed }) => [
                    styles.closeCircleBtn,
                    pressed && { opacity: 0.78 },
                  ]}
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
                  <Ionicons name="close" size={20} color="#FFFFFF" />
                </Pressable>
              </SafeAreaView>

              <View style={styles.heroBrandBox}>
                <Image
                  source={require("../assets/clean-logo-mark.png")}
                  style={styles.heroLogo}
                  resizeMode="contain"
                />
                <Text style={styles.heroWordmark}>Artisan AI</Text>
                <Text style={styles.heroCaption}>
                  {isSeller
                    ? "Your craft, voiced & listed worldwide"
                    : "Handcrafted directly from master artisans"}
                </Text>
              </View>
            </View>
          </ImageBackground>

          {/* Elevated Rounded-Top Form Sheet */}
          <View style={styles.sheet}>
            {/* Segmented Pill Switcher */}
            <View style={styles.switcher}>
              <Pressable
                style={[styles.switchTab, !isSeller && styles.switchTabActive]}
                onPress={() => {
                  setActiveRole("buyer");
                  setErrorMessage("");
                }}
              >
                <Ionicons
                  name="bag-handle-outline"
                  size={16}
                  color={!isSeller ? theme.colors.white : theme.colors.inkMuted}
                />
                <Text
                  style={[
                    styles.switchText,
                    !isSeller && styles.switchTextActive,
                  ]}
                >
                  Customer
                </Text>
              </Pressable>

              <Pressable
                style={[styles.switchTab, isSeller && styles.switchTabActive]}
                onPress={() => {
                  setActiveRole("seller");
                  setErrorMessage("");
                }}
              >
                <Ionicons
                  name="storefront-outline"
                  size={16}
                  color={isSeller ? theme.colors.white : theme.colors.inkMuted}
                />
                <Text
                  style={[
                    styles.switchText,
                    isSeller && styles.switchTextActive,
                  ]}
                >
                  Artisan Studio
                </Text>
              </Pressable>
            </View>

            <Text style={styles.heading}>
              {isSeller ? "Welcome back, Artisan" : "Sign in to explore"}
            </Text>
            <Text style={styles.subheading}>
              {isSeller
                ? "Manage crafts, orders, and Gemini Live voice listings."
                : "Shop authentic GI-tagged crafts with direct artisan pricing."}
            </Text>

            {errorMessage ? (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle"
                  size={18}
                  color={theme.colors.danger}
                />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {!isSeller ? (
              <View style={styles.formBlock}>
                <Pressable
                  style={({ pressed }) => [
                    styles.googleBtn,
                    pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                  ]}
                  onPress={handleGoogleLogin}
                  disabled={googleBusy}
                >
                  {googleBusy ? (
                    <ActivityIndicator color="#EA4335" size="small" />
                  ) : (
                    <AntDesign name="google" size={20} color="#EA4335" />
                  )}
                  <Text style={styles.googleBtnText}>
                    {googleBusy ? "Signing in…" : "Continue with Google"}
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
                  ]}
                  onPress={handleGuestExplore}
                >
                  <Ionicons
                    name="compass-outline"
                    size={18}
                    color={theme.colors.white}
                  />
                  <Text style={styles.primaryBtnText}>
                    Explore as Guest
                  </Text>
                </Pressable>

                <View style={styles.otpNotice}>
                  <Ionicons
                    name="phone-portrait-outline"
                    size={17}
                    color={theme.colors.primary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.otpTitle}>
                      Mobile OTP Sign-In · Coming Soon
                    </Text>
                    <Text style={styles.otpDesc}>
                      Use 1-click Google sign-in or browse directly right now.
                    </Text>
                  </View>
                </View>

                <View style={styles.perksCard}>
                  {[
                    "Real-time handloom & craft order tracking",
                    "Direct enquiries with verified master artisans",
                    "Secure UPI, Card & Cash on Delivery",
                  ].map((perk) => (
                    <View key={perk} style={styles.perkRow}>
                      <Ionicons
                        name="checkmark-circle"
                        size={16}
                        color={theme.colors.success}
                      />
                      <Text style={styles.perkText}>{perk}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <View style={styles.formBlock}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Email or Phone</Text>
                  <View style={styles.inputBox}>
                    <Ionicons
                      name="mail-outline"
                      size={18}
                      color={theme.colors.inkMuted}
                    />
                    <TextInput
                      style={styles.input}
                      placeholder="artisan@domain.in or phone"
                      placeholderTextColor={theme.colors.inkSubtle}
                      value={email}
                      onChangeText={setEmail}
                      autoCapitalize="none"
                      keyboardType="email-address"
                    />
                  </View>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <View style={styles.inputBox}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={18}
                      color={theme.colors.inkMuted}
                    />
                    <TextInput
                      style={styles.input}
                      placeholder="Enter your password"
                      placeholderTextColor={theme.colors.inkSubtle}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!showPassword}
                    />
                    <Pressable
                      onPress={() => setShowPassword((v) => !v)}
                      hitSlop={8}
                    >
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
                    styles.primaryBtn,
                    busy && { opacity: 0.72 },
                    pressed && !busy && { opacity: 0.92 },
                  ]}
                  onPress={handleSellerAuth}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={styles.primaryBtnText}>
                        Enter Artisan Studio
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={18}
                        color={theme.colors.white}
                      />
                    </>
                  )}
                </Pressable>
              </View>
            )}

            <Pressable
              style={styles.switchBottom}
              onPress={() => {
                setActiveRole(isSeller ? "buyer" : "seller");
                setErrorMessage("");
              }}
            >
              <Text style={styles.switchBottomText}>
                {isSeller ? "Shopping as a customer? " : "Are you an artisan seller? "}
                <Text style={styles.switchBottomLink}>
                  {isSeller ? "Customer Sign In" : "Artisan Studio"}
                </Text>
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  scroll: {
    flexGrow: 1,
    backgroundColor: theme.colors.bg,
  },
  heroImg: {
    width: "100%",
    height: 292,
  },
  heroOverlay: {
    flex: 1,
    backgroundColor: "rgba(38, 18, 9, 0.52)",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 44,
  },
  heroTopBar: {
    paddingTop: 8,
  },
  closeCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroBrandBox: {
    alignItems: "center",
  },
  heroLogo: {
    width: 56,
    height: 56,
    marginBottom: 8,
  },
  heroWordmark: {
    fontSize: 28,
    fontWeight: "800",
    color: theme.colors.white,
    letterSpacing: -0.5,
  },
  heroCaption: {
    fontSize: 13,
    color: "rgba(255, 246, 238, 0.9)",
    marginTop: 4,
    fontWeight: "500",
    textAlign: "center",
  },
  sheet: {
    flex: 1,
    marginTop: -26,
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 36,
  },
  switcher: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: 16,
    padding: 4,
    marginBottom: 22,
  },
  switchTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    minHeight: 44,
    borderRadius: 13,
  },
  switchTabActive: {
    backgroundColor: theme.colors.primary,
    ...theme.shadows.xs,
  },
  switchText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  switchTextActive: {
    color: theme.colors.white,
  },
  heading: {
    fontSize: 23,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.4,
  },
  subheading: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 20,
    marginTop: 5,
    marginBottom: 20,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: theme.colors.dangerBorder,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: theme.colors.danger,
  },
  formBlock: {
    gap: 14,
  },
  googleBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 52,
    backgroundColor: theme.colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.sm,
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 52,
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    ...theme.shadows.sm,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.white,
  },
  otpNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: theme.colors.primaryLight,
    borderRadius: 16,
    padding: 14,
    marginTop: 4,
  },
  otpTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.primaryDark,
  },
  otpDesc: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  perksCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs,
  },
  perkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  perkText: {
    flex: 1,
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    fontWeight: "500",
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
    marginLeft: 2,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: theme.colors.cream,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  input: {
    flex: 1,
    fontSize: 14.5,
    color: theme.colors.ink,
  },
  switchBottom: {
    marginTop: 24,
    alignItems: "center",
    paddingVertical: 8,
  },
  switchBottomText: {
    fontSize: 13,
    color: theme.colors.inkMuted,
  },
  switchBottomLink: {
    color: theme.colors.primary,
    fontWeight: "800",
  },
});
