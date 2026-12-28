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
  useWindowDimensions,
  ImageBackground,
  Image,
  StatusBar,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { buyerReturnPath, GUEST_TOKEN } from "../src/sessionPolicy";
import { Flower } from "../src/components/CraftBanner";
import { useI18n } from "../src/i18n";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { saveSession } from "../src/storage";
import { useSessionNavigation } from "../src/useSessionNavigation";
import { theme } from "../src/theme";

const { colors: c, typography } = theme;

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
  const resetSessionScreen = useSessionNavigation();
  const params = useLocalSearchParams<{ role?: string; redirect?: string; expired?: string }>();
  const [activeRole, setActiveRole] = useState<"seller" | "buyer">(
    params.role === "seller" ? "seller" : "buyer"
  );
  const isSeller = activeRole === "seller";
  const { height } = useWindowDimensions();
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSellerAuth = async () => {
    setErrorMessage("");
    if (!email.trim() || !password) {
      setErrorMessage(tr("Enter your email or phone and password.", "ఇమెయిల్ లేదా ఫోన్, పాస్‌వర్డ్ నమోదు చేయండి."));
      return;
    }

    setBusy(true);
    try {
      const data = await api.loginSeller(email.trim(), password);
      if (!data?.access_token) {
        throw new Error("No access token returned by server.");
      }

      await saveSession(data.access_token, "STUDIO", data.user);
      resetSessionScreen("/seller");
    } catch (err: any) {
      const detail = err?.detail || err?.message || "";
      if (err?.status === 401 || err?.status === 403) {
        setErrorMessage(
          detail ||
            tr(
              "Check your sign-in details and try again.",
              "మీ వివరాలు తనిఖీ చేసి మళ్లీ ప్రయత్నించండి."
            )
        );
      } else {
        setErrorMessage(
          detail
            ? String(detail)
            : tr("Couldn’t sign in. Try again in a moment.", "లాగిన్ కాలేదు. మళ్లీ ప్రయత్నించండి.")
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage("");
    if (!WEB_CLIENT_ID) {
      setErrorMessage(
        tr(
          "Google sign-in is missing client configuration in this build.",
          "ఈ బిల్డ్‌లో Google క్లయింట్ కాన్ఫిగరేషన్ లేదు."
        )
      );
      return;
    }

    const nativeAuth = getNativeGoogleSignin();
    if (nativeAuth) {
      setGoogleBusy(true);
      try {
        await nativeAuth.GoogleSignin.hasPlayServices({
          showPlayServicesUpdateDialog: true,
        });
        await nativeAuth.GoogleSignin.signOut().catch(() => {});
        const result = await nativeAuth.GoogleSignin.signIn();

        if (result.type === "cancelled") {
          return;
        }

        let idToken: string | undefined = result.data?.idToken || undefined;
        let accessToken: string | undefined = undefined;
        try {
          const tokens = await nativeAuth.GoogleSignin.getTokens();
          if (!idToken && tokens?.idToken) idToken = tokens.idToken;
          if (tokens?.accessToken) accessToken = tokens.accessToken;
        } catch {
          // Proceed with whichever token signIn() already provided
        }

        if (!idToken && !accessToken) {
          throw new Error("Google did not return a sign-in token. Please try again.");
        }

        const data = await api.googleLoginBuyer({
          token: idToken,
          access_token: accessToken,
        });
        if (!data?.access_token) {
          throw new Error("Server could not verify Google account.");
        }

        await saveSession(data.access_token, "MARKETPLACE", data.user);
        resetSessionScreen(buyerReturnPath(params.redirect));
        return;
      } catch (err: any) {
        const code = String(err?.code ?? "");
        const msg = String(err?.detail || err?.message || "");
        if (
          code === "SIGN_IN_CANCELLED" ||
          code === "ERR_REQUEST_CANCELED" ||
          code === "12501" ||
          msg.toLowerCase().includes("cancelled") ||
          msg.toLowerCase().includes("dismissed")
        ) {
          return;
        }
        if (code === "10" || code === "DEVELOPER_ERROR" || msg.includes("DEVELOPER_ERROR")) {
          setErrorMessage(
            tr(
              "Google Sign-In config error (code 10): verify SHA-1 & package name in Google Cloud Console.",
              "Google సైన్-ఇన్ కాన్ఫిగరేషన్ లోపం (code 10): SHA-1 & package name చెక్ చేయండి."
            )
          );
        } else if (msg) {
          setErrorMessage(msg);
        } else {
          setErrorMessage(
            tr(
              "Google sign-in failed. Try again or browse as a guest.",
              "Google లాగిన్ కాలేదు. మళ్లీ ప్రయత్నించండి."
            )
          );
        }
      } finally {
        setGoogleBusy(false);
      }
      return;
    }

    setErrorMessage(
      tr(
        "Google Play Services is required. You can still browse as a guest.",
        "Google Play Services అవసరం. అతిథిగా చూడవచ్చు."
      )
    );
  };

  const pending = googleBusy || busy;
  const explore = async () => {
    setBusy(true);
    try {
      await saveSession(GUEST_TOKEN, "MARKETPLACE", {
        name: "Guest Explorer", email: "guest@artisanai.in", role: "BUYER",
      });
      resetSessionScreen("/buyer");
    } catch {
      setErrorMessage(tr("Couldn’t open the marketplace. Try again.", "మార్కెట్ తెరవలేదు. మళ్లీ ప్రయత్నించండి."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={c.bg} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.brandRow}>
            <Image source={require("../assets/clean-logo-mark.png")} style={{ width: 36, height: 36 }} resizeMode="contain" />
            <Text style={styles.brand}>Artisan AI</Text>
            <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={tr("Close", "మూసివేయి")}
              disabled={pending} onPress={() => router.canGoBack() ? router.back() : router.replace(buyerReturnPath(params.redirect))}>
              <Ionicons name="close" size={22} color={c.ink} />
            </Pressable>
          </View>
          <ImageBackground source={LOGIN_HERO} resizeMode="cover"
            style={[styles.photo, { height: Math.min(265, Math.max(122, height * (isSeller ? 0.22 : 0.3))) }]}>
            <View style={styles.stamp}><Flower size={34} /></View>
          </ImageBackground>
          <View style={styles.tabs}>
            {(["buyer", "seller"] as const).map(role => {
              const selected = role === activeRole;
              return (
                <Pressable key={role} disabled={pending} accessibilityRole="tab" accessibilityState={{ selected, disabled: pending }}
                  style={[styles.tab, selected && styles.selected]} onPress={() => {
                    if (selected) return;
                    setErrorMessage("");
                    setPassword("");
                    setShowPassword(false);
                    setActiveRole(role);
                  }}>
                  <Ionicons name={role === "buyer" ? "bag-handle-outline" : "storefront-outline"}
                    size={18} color={selected ? c.white : c.inkMuted} />
                  <Text style={[styles.tabText, selected && { color: c.white }]}>
                    {role === "buyer" ? tr("Buyer", "కొనుగోలుదారు") : tr("Artisan", "కళాకారుడు")}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {isSeller ? tr("Open your studio", "మీ స్టూడియో తెరవండి") : tr("Find a craft you love", "మీకు నచ్చిన కళను కనుగొనండి")}
          </Text>
          <Text style={styles.description}>
            {isSeller ? tr("Manage your listings, sales and enquiries.", "మీ వస్తువులు, అమ్మకాలు, సందేశాలు చూడండి.")
              : tr("Sign in to save favourites and track orders.", "ఇష్టమైనవి సేవ్ చేయడానికి, ఆర్డర్లు చూడటానికి లాగిన్ అవ్వండి.")}
          </Text>
          {(errorMessage || params.expired === "1") && (
            <Text accessibilityLiveRegion="polite" style={[styles.notice, !!errorMessage && styles.error]}>
              {errorMessage || tr("Your session expired. Please sign in again.", "మీ సెషన్ ముగిసింది. మళ్లీ లాగిన్ అవ్వండి.")}
            </Text>
          )}
          {isSeller ? (
            <>
              <Text style={styles.label}>{tr("Email or phone", "ఇమెయిల్ లేదా ఫోన్")}</Text>
              <View style={styles.field}>
                <Ionicons name="person-outline" size={19} color={c.primary} />
                <TextInput style={styles.input} autoCapitalize="none" autoCorrect={false} autoComplete="username"
                  placeholder="name@example.com" placeholderTextColor={c.inkSubtle}
                  value={email} onChangeText={setEmail} editable={!pending} accessibilityLabel={tr("Email or phone", "ఇమెయిల్ లేదా ఫోన్")} />
              </View>
              <Text style={styles.label}>{tr("Password", "పాస్‌వర్డ్")}</Text>
              <View style={styles.field}>
                <Ionicons name="lock-closed-outline" size={19} color={c.primary} />
                <TextInput style={styles.input} secureTextEntry={!showPassword} autoCapitalize="none"
                  value={password} onChangeText={setPassword} autoComplete="current-password" autoCorrect={false}
                  editable={!pending} accessibilityLabel={tr("Password", "పాస్‌వర్డ్")}
                  onSubmitEditing={() => { if (!pending) void handleSellerAuth(); }} returnKeyType="go" />
                <Pressable onPress={() => setShowPassword(v => !v)} hitSlop={10} accessibilityRole="button"
                  accessibilityLabel={showPassword ? tr("Hide password", "పాస్‌వర్డ్ దాచు") : tr("Show password", "పాస్‌వర్డ్ చూపు")}>
                  <Ionicons name={showPassword ? "eye-off-outline" : "eye-outline"} size={21} color={c.inkMuted} />
                </Pressable>
              </View>
            </>
          ) : null}
          <Pressable accessibilityRole="button" disabled={pending} onPress={isSeller ? handleSellerAuth : handleGoogleLogin}
            style={({ pressed }) => [styles.action, (pressed || pending) && { opacity: 0.7 }]}>
            {pending ? <ActivityIndicator color={c.white} /> : (
              <>
                {!isSeller && <AntDesign name="google" size={19} color={c.white} />}
                <Text style={styles.actionText}>{isSeller ? tr("Sign in to studio", "స్టూడియోలో లాగిన్ అవ్వండి") : tr("Continue with Google", "Google తో కొనసాగండి")}</Text>
                {isSeller && <Ionicons name="arrow-forward" size={19} color={c.white} />}
              </>
            )}
          </Pressable>
          {!isSeller && <Pressable accessibilityRole="button" disabled={pending} onPress={explore}
            style={({ pressed }) => [styles.action, styles.guest, pressed && { opacity: 0.65 }]}>
            <Text style={[styles.actionText, { color: c.primary }]}>{tr("Browse as guest", "అతిథిగా చూడండి")}</Text>
            <Ionicons name="arrow-forward" size={18} color={c.primary} />
          </Pressable>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingBottom: 32, width: "100%", maxWidth: 540, alignSelf: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 14 },
  brand: { ...typography.display, fontSize: 25, color: c.forest, flex: 1 },
  close: { backgroundColor: c.surfaceMuted, alignItems: "center", justifyContent: "center", width: 42, height: 42, borderRadius: 21 },
  photo: { borderRadius: 26, borderTopRightRadius: 84, overflow: "hidden", justifyContent: "flex-end", padding: 14 },
  stamp: { alignSelf: "flex-start", borderRadius: 26, padding: 9, backgroundColor: c.forest },
  tabs: { flexDirection: "row", padding: 5, backgroundColor: c.surfaceMuted, borderRadius: 26, marginVertical: 22 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, padding: 8, minHeight: 44, borderRadius: 22 },
  selected: { backgroundColor: c.forest },
  tabText: { fontWeight: "700", fontSize: 14, color: c.inkMuted, flexShrink: 1 },
  title: { ...typography.display, fontSize: 29, color: c.forest },
  description: { fontSize: 15, color: c.inkMuted, lineHeight: 22, marginTop: 7 },
  notice: { backgroundColor: c.accentLight, color: c.accentDark, padding: 12, fontSize: 14, borderRadius: 12, marginTop: 14 },
  error: { backgroundColor: c.dangerLight, color: c.danger },
  label: { fontSize: 14, fontWeight: "600", color: c.ink, marginTop: 16, marginBottom: 7 },
  field: { minHeight: 52, backgroundColor: c.white, borderRadius: 15, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 10 },
  input: { flex: 1, minWidth: 0, color: c.ink, fontSize: 16, paddingVertical: 12 },
  action: { flexDirection: "row", gap: 10, justifyContent: "center", alignItems: "center", marginTop: 22, padding: 14, backgroundColor: c.primary, borderRadius: 18, minHeight: 54 },
  actionText: { color: c.white, fontSize: 16, fontWeight: "700", textAlign: "center", flexShrink: 1 },
  guest: { backgroundColor: c.white, borderWidth: 1, borderColor: c.border, marginTop: 12 },
});
