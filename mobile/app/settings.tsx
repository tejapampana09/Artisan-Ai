import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Switch,
  Alert,
  TextInput,
  StatusBar,
  Modal,
  ActivityIndicator,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { Flower } from "../src/components/CraftBanner";
import { useSessionNavigation } from "../src/useSessionNavigation";
import { theme } from "../src/theme";
import {
  getSession,
  clearSession,
  getUserProfilePhoto,
  setUserProfilePhoto,
} from "../src/storage";
import { AppLanguage, useI18n } from "../src/i18n";
import { AppUpdateModal } from "../src/components";
import {
  checkForAppUpdate,
  AppUpdateInfo,
  CURRENT_APP_VERSION,
} from "../src/services/appUpdater";

import { savedDeliveryLine, setDeliveryLine } from "../src/address";
const SETTINGS_NOTIFS_KEY = "artisan_notifications_settings";


export default function SettingsScreen() {
  const resetSessionScreen = useSessionNavigation();
  const { language, setLanguage, t } = useI18n();
  const [session, setSession] = useState<{
    token: string | null;
    domain: "STUDIO" | "MARKETPLACE" | null;
    user: any;
  }>({ token: null, domain: null, user: null });

  const [savedAddress, setSavedAddress] = useState<string>("");
  const [editingAddress, setEditingAddress] = useState<boolean>(false);
  const [tempAddress, setTempAddress] = useState<string>("");
  const [detectingGps, setDetectingGps] = useState<boolean>(false);

  const [orderNotifs, setOrderNotifs] = useState<boolean>(true);
  const [promoNotifs, setPromoNotifs] = useState<boolean>(true);
  const [aiTipsNotifs, setAiTipsNotifs] = useState<boolean>(true);

  const [showSignOutModal, setShowSignOutModal] = useState<boolean>(false);
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  const [showCouponsModal, setShowCouponsModal] = useState<boolean>(false);

  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [showPhotoModal, setShowPhotoModal] = useState<boolean>(false);

  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [manualUpdateInfo, setManualUpdateInfo] = useState<AppUpdateInfo | null>(
    null
  );
  const [showManualUpdateModal, setShowManualUpdateModal] =
    useState<boolean>(false);

  const handlePickFromGallery = async () => {
    setShowPhotoModal(false);
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please allow gallery access to select your profile picture."
        );
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const uri = res.assets[0].uri;
        setProfilePhoto(uri);
        await setUserProfilePhoto(uri);
      }
    } catch (e) {
      console.warn("Gallery pick error:", e);
    }
  };

  const handleTakePhoto = async () => {
    setShowPhotoModal(false);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission Required",
          "Please allow camera access to take a profile picture."
        );
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets && res.assets.length > 0) {
        const uri = res.assets[0].uri;
        setProfilePhoto(uri);
        await setUserProfilePhoto(uri);
      }
    } catch (e) {
      console.warn("Camera capture error:", e);
    }
  };

  const handleRemovePhoto = async () => {
    setShowPhotoModal(false);
    setProfilePhoto(null);
    await setUserProfilePhoto(null);
  };

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    const res = await checkForAppUpdate(false);
    setCheckingUpdate(false);
    if (res.unavailable) {
      Alert.alert("Update check unavailable", "Please check your connection and try again.");
    } else if (res.hasUpdate && res.updateInfo) {
      setManualUpdateInfo(res.updateInfo);
      setShowManualUpdateModal(true);
    } else {
      Alert.alert(
        language === "te"
          ? "తాజా వెర్షన్!"
          : language === "hi"
          ? "नवीनतम संस्करण!"
          : "Up to Date!",
        language === "te"
          ? "మీరు Artisan AI తాజా వెర్షన్‌ను ఉపయోగిస్తున్నారు."
          : language === "hi"
          ? "आप Artisan AI का नवीनतम संस्करण उपयोग कर रहे हैं।"
          : "You are already using the latest version of Artisan AI."
      );
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadSettings();
    }, [])
  );

  const loadSettings = async () => {
    try {
      const sess = await getSession();
      setSession(sess);
      setProfilePhoto(null);
      setSavedAddress("");
      setTempAddress("");

      const savedPhoto = await getUserProfilePhoto();
      if (savedPhoto) {
        setProfilePhoto(savedPhoto);
      } else if (
        sess?.user?.avatar_url &&
        !String(sess.user.avatar_url).includes(".svg")
      ) {
        setProfilePhoto(sess.user.avatar_url);
      }

      const addr = await savedDeliveryLine();
      if (addr) {
        setSavedAddress(addr);
        setTempAddress(addr);
      }

      const notifs = await AsyncStorage.getItem(SETTINGS_NOTIFS_KEY);
      if (notifs) {
        const parsed = JSON.parse(notifs);
        setOrderNotifs(parsed.order ?? true);
        setPromoNotifs(parsed.promo ?? true);
        setAiTipsNotifs(parsed.aiTips ?? true);
      }
    } catch (e) {
      console.warn("Failed to load settings:", e);
    }
  };

  const handleSelectLanguage = async (lang: AppLanguage) => {
    await setLanguage(lang);
  };

  const handleSaveAddress = async () => {
    if (!tempAddress.trim()) {
      Alert.alert("Address Empty", "Please enter a valid delivery address.");
      return;
    }
    setSavedAddress(tempAddress.trim());
    await setDeliveryLine(tempAddress.trim());
    setEditingAddress(false);
    Alert.alert("Saved", "Your delivery address has been updated.");
  };

  const handleDetectSettingsGps = async () => {
    setDetectingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      let lat: number | null = null;
      let lng: number | null = null;

      if (status === "granted") {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
      }

      if (lat === null || lng === null) {
        Alert.alert(
          "Permission Required",
          "Please allow location access to auto-fill address."
        );
        setDetectingGps(false);
        return;
      }

      let detStreet = "";
      let detDistrict = "";
      let detCity = "";
      let detState = "";
      let detPincode = "";

      try {
        const rev = await Location.reverseGeocodeAsync({
          latitude: lat,
          longitude: lng,
        });
        if (rev && rev.length > 0) {
          const item = rev[0];
          detStreet = [item.name, item.street].filter(Boolean).join(", ");
          detDistrict = item.district || item.subregion || "";
          detCity = item.city || "";
          detState = item.region || "";
          detPincode = item.postalCode || "";
        }
      } catch {}

      if (!detPincode || (!detDistrict && !detCity)) {
        try {
          const osmRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            {
              headers: {
                "Accept-Language": "en",
                "User-Agent": "ArtisanAI-Mobile/1.0",
              },
            }
          );
          if (osmRes.ok) {
            const data = await osmRes.json();
            const addr = data.address || {};
            if (!detStreet)
              detStreet = [
                addr.road || addr.pedestrian || addr.suburb,
                addr.neighbourhood,
              ]
                .filter(Boolean)
                .join(", ");
            if (!detCity)
              detCity = addr.city || addr.town || addr.village || "";
            if (!detDistrict)
              detDistrict = addr.state_district || addr.county || detCity || "";
            if (!detState) detState = addr.state || "";
            if (!detPincode) detPincode = addr.postcode || "";
          }
        } catch {}
      }

      const cleanPin = detPincode
        ? detPincode.replace(/\D/g, "").slice(0, 6)
        : "";
      const cityDistrict =
        detCity && detDistrict && detCity !== detDistrict
          ? `${detCity}, ${detDistrict}`
          : detCity || detDistrict;
      const fullAddress = [detStreet, cityDistrict, detState, cleanPin]
        .filter(Boolean)
        .join(", ");

      if (fullAddress) setTempAddress(fullAddress);
    } finally {
      setDetectingGps(false);
    }
  };

  const toggleNotif = async (
    key: "order" | "promo" | "aiTips",
    val: boolean
  ) => {
    const nextOrder = key === "order" ? val : orderNotifs;
    const nextPromo = key === "promo" ? val : promoNotifs;
    const nextAi = key === "aiTips" ? val : aiTipsNotifs;

    if (key === "order") setOrderNotifs(val);
    if (key === "promo") setPromoNotifs(val);
    if (key === "aiTips") setAiTipsNotifs(val);

    await AsyncStorage.setItem(
      SETTINGS_NOTIFS_KEY,
      JSON.stringify({ order: nextOrder, promo: nextPromo, aiTips: nextAi })
    );
  };

  const isLoggedIn = Boolean(
    session.token &&
      session.token !== "guest_buyer_token" &&
      session.user
  );
  const user = session.user;
  const isSeller = session.domain === "STUDIO";
  const displayName = isLoggedIn
    ? user?.full_name ||
      user?.name ||
      (isSeller ? "Artisan" : "Buyer")
    : "Welcome to Artisan AI";
  const userInitials = isLoggedIn
    ? displayName
        .split(" ")
        .filter(Boolean)
        .map((w: string) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "A";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.bg} />

      {/* Editorial Floating Header */}
      <View style={styles.topHeader}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace(isSeller ? "/seller" : "/buyer");
          }}
          style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.78 }]}
          hitSlop={8}
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.ink} />
        </Pressable>

        <Text style={styles.headerTitle}>
          {language === "te" ? "సెట్టింగ్స్" : "Settings"}
        </Text>

        <Pressable
          onPress={() => router.push(isSeller ? "/seller-profile" : "/buyer-cart")}
          style={({ pressed }) => [styles.circleBtn, pressed && { opacity: 0.78 }]}
          hitSlop={8}
          accessibilityLabel={isSeller ? "Studio profile" : "Bag"}
        >
          <Ionicons
            name={isSeller ? "storefront-outline" : "bag-outline"}
            size={20}
            color={theme.colors.ink}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroOuter}>
          <View style={styles.heroCard}>
            <View pointerEvents="none" style={styles.decoration}><Flower size={158} /></View>
            <View style={styles.heroProfileRow}>
              <Pressable
                style={styles.avatarWrap}
                onPress={() => setShowPhotoModal(true)}
                hitSlop={6}
                accessibilityLabel="Change profile picture"
              >
                {profilePhoto ? (
                  <Image
                    source={{ uri: profilePhoto }}
                    style={styles.avatarImg}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>{userInitials}</Text>
                  </View>
                )}
                <View style={styles.cameraBadge}>
                  <Ionicons name="camera" size={12} color={theme.colors.primary} />
                </View>
              </Pressable>

              <View style={styles.heroMetaCol}>
                <Text style={styles.heroName} numberOfLines={1}>
                  {displayName}
                </Text>
                <Text style={styles.heroSub} numberOfLines={1}>
                  {isLoggedIn
                    ? user?.email || user?.phone || "Active Member"
                    : "Sign in to place and track orders"}
                </Text>
                {isLoggedIn && (
                  <View style={styles.heroRoleBadge}>
                    <Ionicons
                      name={isSeller ? "storefront-outline" : "bag-handle-outline"}
                      size={11}
                      color={theme.colors.white}
                    />
                    <Text style={styles.heroRoleText}>
                      {isSeller ? "ARTISAN STUDIO" : "BUYER"}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {!isLoggedIn && (
              <Pressable
                style={({ pressed }) => [
                  styles.heroSignInBtn,
                  pressed && { opacity: 0.92 },
                ]}
                onPress={() => router.push("/login")}
              >
                <Text style={styles.heroSignInText}>Sign In / Create Account</Text>
                <Ionicons
                  name="arrow-forward"
                  size={15}
                  color={theme.colors.primary}
                />
              </Pressable>
            )}
          </View>
        </View>

        {/* 4 Floating Quick Action Tiles */}
        <View style={styles.quickRow}>
          {[
            {
              icon: "cube-outline" as const,
              label: t("orders"),
              bg: theme.colors.primaryLight,
              color: theme.colors.primary,
              onPress: () =>
                router.push(isSeller ? "/seller-orders" : "/buyer-orders"),
            },
            {
              icon: isSeller ? "grid-outline" as const : "heart-outline" as const,
              label: isSeller ? t("creations") : t("saved"),
              bg: theme.colors.accentLight,
              color: theme.colors.accentDark,
              onPress: () => router.push(isSeller ? "/seller-products" : "/buyer-wishlist"),
            },
            {
              icon: "pricetag-outline" as const,
              label: "Coupons",
              bg: theme.colors.warningLight,
              color: theme.colors.warning,
              onPress: () => setShowCouponsModal(true),
            },
            {
              icon: "headset-outline" as const,
              label: "Help",
              bg: theme.colors.successLight,
              color: theme.colors.success,
              onPress: () => setShowHelpModal(true),
            },
          ].map((tile) => (
            <Pressable
              key={tile.label}
              style={({ pressed }) => [
                styles.quickCard,
                pressed && { opacity: 0.86, transform: [{ scale: 0.97 }] },
              ]}
              onPress={tile.onPress}
            >
              <View style={[styles.quickIcon, { backgroundColor: tile.bg }]}>
                <Ionicons name={tile.icon} size={20} color={tile.color} />
              </View>
              <Text style={styles.quickLabel} numberOfLines={2} adjustsFontSizeToFit>
                {tile.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {!isSeller && (
          <View style={styles.section}>
            <View style={styles.groupCard}>
              <MenuRow
                icon="storefront-outline"
                iconBg={theme.colors.primaryLight}
                iconColor={theme.colors.primary}
                title={t("sellAsArtisan")}
                desc={language === "te" ? "మీ స్టూడియో ఖాతాతో లాగిన్ అవ్వండి" : "Sign in with your studio account"}
                onPress={() => router.push({ pathname: "/login", params: { role: "seller" } })}
              />
            </View>
          </View>
        )}

        {/* Seller Studio Tools Group */}
        {isSeller && (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>ARTISAN STUDIO</Text>
            <View style={styles.groupCard}>
              <MenuRow
                icon="grid-outline"
                iconBg={theme.colors.accentLight}
                iconColor={theme.colors.accentDark}
                title="Craft Catalog & Stock"
                desc="Manage listings, prices & inventory"
                onPress={() => router.push("/seller-products")}
              />
              <View style={styles.divider} />
              <MenuRow
                icon="bicycle-outline"
                iconBg={theme.colors.primaryLight}
                iconColor={theme.colors.primary}
                title="Orders & Dispatch"
                desc="Packing list & ONDC fulfillment"
                onPress={() => router.push("/seller-orders")}
              />
              <View style={styles.divider} />
              <MenuRow
                icon="trending-up-outline"
                iconBg={theme.colors.successLight}
                iconColor={theme.colors.success}
                title="Market Intelligence"
                desc="Demand trends & pricing insights"
                onPress={() => router.push("/seller-business")}
              />
            </View>
          </View>
        )}

        {/* Preferences Section */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>PREFERENCES</Text>
          <View style={styles.groupCard}>
            {/* Inline Language Pills */}
            <View style={styles.langBlock}>
              <View style={styles.menuRowInner}>
                <View style={[styles.rowIcon, { backgroundColor: theme.colors.primaryLight }]}>
                  <Ionicons name="language-outline" size={18} color={theme.colors.primary} />
                </View>
                <View style={styles.rowTextCol}>
                  <Text style={styles.rowTitle}>{t("appLanguage")}</Text>
                  <Text style={styles.rowDesc}>{t("selectInterfaceLanguage")}</Text>
                </View>
              </View>
              <View style={styles.langPillsRow}>
                {[
                  { label: "English", code: "en" as AppLanguage },
                  { label: "తెలుగు", code: "te" as AppLanguage },
                  { label: "हिन्दी", code: "hi" as AppLanguage },
                  { label: "தமிழ்", code: "ta" as AppLanguage },
                  { label: "বাংলা", code: "bn" as AppLanguage },
                ].map((item) => {
                  const active = language === item.code;
                  return (
                    <Pressable
                      key={item.code}
                      onPress={() => handleSelectLanguage(item.code)}
                      style={[
                        styles.langChip,
                        active && styles.langChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.langChipText,
                          active && styles.langChipTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.divider} />

            {/* Delivery Address Row */}
            <Pressable
              style={styles.menuRow}
              onPress={() => setEditingAddress((v) => !v)}
            >
              <View style={[styles.rowIcon, { backgroundColor: theme.colors.cream }]}>
                <Ionicons name="location-outline" size={18} color={theme.colors.primary} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>{t("savedDeliveryAddress")}</Text>
                <Text style={styles.rowDesc} numberOfLines={1}>
                  {savedAddress || "Add your home or studio address"}
                </Text>
              </View>
              <Text style={styles.editLink}>
                {editingAddress ? "Close" : savedAddress ? "Edit" : "Add"}
              </Text>
            </Pressable>

            {editingAddress && (
              <View style={styles.addressEditor}>
                <View style={styles.addressEditorTop}>
                  <Text style={styles.addressEditorLabel}>Delivery Location</Text>
                  <Pressable
                    onPress={handleDetectSettingsGps}
                    disabled={detectingGps}
                    style={styles.gpsBtn}
                  >
                    {detectingGps ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.colors.primary}
                        style={{ marginRight: 5 }}
                      />
                    ) : (
                      <Ionicons
                        name="locate"
                        size={13}
                        color={theme.colors.primary}
                        style={{ marginRight: 5 }}
                      />
                    )}
                    <Text style={styles.gpsBtnText}>
                      {detectingGps ? "Detecting..." : "Use GPS"}
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  style={styles.addressInput}
                  value={tempAddress}
                  onChangeText={setTempAddress}
                  placeholder="House No, Street, Landmark, City, PIN"
                  placeholderTextColor={theme.colors.inkSubtle}
                  multiline
                />

                <Pressable
                  style={({ pressed }) => [
                    styles.saveAddrBtn,
                    pressed && { opacity: 0.9 },
                  ]}
                  onPress={handleSaveAddress}
                >
                  <Text style={styles.saveAddrBtnText}>Save Address</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.divider} />

            <MenuRow
              icon="map-outline"
              iconBg={theme.colors.accentLight}
              iconColor={theme.colors.accentDark}
              title="Heritage Craft Map"
              desc="Explore GI craft clusters across India"
              onPress={() => router.push("/craft-map" as any)}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="sparkles-outline"
              iconBg={theme.colors.primaryLight}
              iconColor={theme.colors.primary}
              title="Gemini AI Craft Guide"
              desc="Ask in voice or text about Indian crafts"
              onPress={() => router.push("/buyer-assistant")}
            />
          </View>
        </View>

        {/* Notifications Section */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>NOTIFICATIONS</Text>
          <View style={styles.groupCard}>
            <SwitchRow
              title="Order Status Alerts"
              desc="Updates when artisan packs & ships"
              value={orderNotifs}
              onValueChange={(v) => toggleNotif("order", v)}
            />
            <View style={styles.divider} />
            <SwitchRow
              title="Heritage Drops & Offers"
              desc="New arrivals and seasonal discounts"
              value={promoNotifs}
              onValueChange={(v) => toggleNotif("promo", v)}
            />
            <View style={styles.divider} />
            <SwitchRow
              title="AI Care & Craft Tips"
              desc="Stories & preservation advice"
              value={aiTipsNotifs}
              onValueChange={(v) => toggleNotif("aiTips", v)}
            />
          </View>
        </View>

        {/* Support & Legal */}
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>SUPPORT & LEGAL</Text>
          <View style={styles.groupCard}>
            <MenuRow
              icon="help-circle-outline"
              iconBg={theme.colors.cream}
              iconColor={theme.colors.inkMuted}
              title="FAQs & Customer Care"
              desc="24x7 order & artisan support"
              onPress={() => setShowHelpModal(true)}
            />
            <View style={styles.divider} />
            <MenuRow
              icon="document-text-outline"
              iconBg={theme.colors.cream}
              iconColor={theme.colors.inkMuted}
              title="Terms of Use"
              desc="Fair trade & ONDC buyer protection"
              onPress={() =>
                Alert.alert(
                  "Terms of Use",
                  "Artisan AI connects verified Indian craftspeople directly with buyers through fair-trade principles and ONDC standards."
                )
              }
            />
            <View style={styles.divider} />
            <MenuRow
              icon="shield-checkmark-outline"
              iconBg={theme.colors.cream}
              iconColor={theme.colors.inkMuted}
              title="Privacy Policy"
              desc="How your data is secured"
              onPress={() =>
                Alert.alert(
                  "Privacy Policy",
                  "Android protects your sign-in token with secure storage. Saved addresses, your bag and offline listings use local app storage. Sign out before sharing this device."
                )
              }
            />
            <View style={styles.divider} />
            <Pressable
              style={styles.menuRow}
              onPress={handleManualCheckUpdate}
              disabled={checkingUpdate}
            >
              <View style={[styles.rowIcon, { backgroundColor: theme.colors.accentLight }]}>
                <Ionicons name="cloud-download-outline" size={18} color={theme.colors.accentDark} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>
                  {language === "te"
                    ? "అప్‌డేట్‌లు పరిశీలించండి"
                    : "App Updates"}
                </Text>
                <Text style={styles.rowDesc}>
                  Version {CURRENT_APP_VERSION}
                </Text>
              </View>
              {checkingUpdate ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <View style={styles.checkPill}>
                  <Text style={styles.checkPillText}>Check</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* Bottom Auth CTA */}
        {isLoggedIn ? (
          <Pressable
            style={({ pressed }) => [
              styles.logoutBtn,
              pressed && { opacity: 0.85 },
            ]}
            onPress={() => setShowSignOutModal(true)}
          >
            <Ionicons
              name="log-out-outline"
              size={18}
              color={theme.colors.danger}
            />
            <Text style={styles.logoutBtnText}>Sign Out</Text>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.loginBtn,
              pressed && { opacity: 0.9 },
            ]}
            onPress={() => router.push("/login")}
          >
            <Text style={styles.loginBtnText}>Sign In / Create Account</Text>
          </Pressable>
        )}

        <View style={styles.footer}>
          <Image
            source={require("../assets/clean-logo-mark.png")}
            style={styles.footerLogo}
            resizeMode="contain"
          />
          <Text style={styles.footerText}>
            Artisan AI • v{CURRENT_APP_VERSION} • Direct Fair Trade
          </Text>
        </View>
      </ScrollView>

      {/* Sign Out Modal */}
      <Modal
        visible={showSignOutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSignOutModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowSignOutModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <View style={styles.signOutBadge}>
              <Ionicons
                name="log-out-outline"
                size={26}
                color={theme.colors.danger}
              />
            </View>
            <Text style={styles.sheetTitle}>Sign out of Artisan AI?</Text>
            <Text style={styles.sheetSub}>
              You'll need to sign in again to view orders, bag, and artisan
              enquiries.
            </Text>

            {isLoggedIn && (
              <View style={styles.accountChip}>
                <View style={styles.accountAvatar}>
                  <Text style={styles.accountAvatarText}>{userInitials}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.accountName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <Text style={styles.accountEmail} numberOfLines={1}>
                    {user?.email || "Logged in"}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.sheetActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setShowSignOutModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.confirmBtn}
                onPress={async () => {
                  setShowSignOutModal(false);
                  await clearSession();
                  setSession({ token: null, domain: null, user: null });
                  resetSessionScreen("/buyer");
                }}
              >
                <Text style={styles.confirmBtnText}>Sign Out</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Coupons Modal */}
      <Modal
        visible={showCouponsModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCouponsModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowCouponsModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Heritage Offers</Text>
            <Text style={styles.sheetSub}>
              Apply at checkout on authentic handcrafted creations.
            </Text>

            <View style={styles.couponCard}>
              <View style={styles.couponTag}>
                <Text style={styles.couponTagText}>FLAT 15% OFF</Text>
              </View>
              <Text style={styles.couponCode}>HERITAGE15</Text>
              <Text style={styles.couponDesc}>
                Valid on Kalamkari paintings & Kondapalli wooden toys above
                ₹1,000
              </Text>
            </View>

            <View style={styles.couponCard}>
              <View
                style={[
                  styles.couponTag,
                  { backgroundColor: theme.colors.success },
                ]}
              >
                <Text style={styles.couponTagText}>FREE SHIPPING</Text>
              </View>
              <Text style={styles.couponCode}>ONDCFREESHIP</Text>
              <Text style={styles.couponDesc}>
                Zero delivery fee on direct artisan dispatched orders nationwide
              </Text>
            </View>

            <Pressable
              style={styles.sheetCloseBtn}
              onPress={() => setShowCouponsModal(false)}
            >
              <Text style={styles.sheetCloseBtnText}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Help Modal */}
      <Modal
        visible={showHelpModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowHelpModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowHelpModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>24×7 Support</Text>
            <Text style={styles.sheetSub}>
              Questions about orders, returns, or artisan studios?
            </Text>

            {[
              {
                icon: "mail-outline" as const,
                title: "Email Support",
                sub: "support@artisanai.in",
              },
              {
                icon: "call-outline" as const,
                title: "Toll-Free Helpline",
                sub: "1800-ARTISAN (9 AM – 8 PM IST)",
              },
              {
                icon: "chatbubbles-outline" as const,
                title: "Direct Artisan Enquiry",
                sub: "Message craftspeople from any product page",
              },
            ].map((h) => (
              <View key={h.title} style={styles.helpRow}>
                <View style={styles.helpIcon}>
                  <Ionicons
                    name={h.icon}
                    size={19}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.helpTitle}>{h.title}</Text>
                  <Text style={styles.helpSub}>{h.sub}</Text>
                </View>
              </View>
            ))}

            <Pressable
              style={styles.sheetCloseBtn}
              onPress={() => setShowHelpModal(false)}
            >
              <Text style={styles.sheetCloseBtnText}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Profile Photo Picker Modal */}
      <Modal
        visible={showPhotoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPhotoModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowPhotoModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Profile Photo</Text>
            <Text style={styles.sheetSub}>
              Choose how you'd like to update your photo.
            </Text>

            <Pressable style={styles.photoOption} onPress={handleTakePhoto}>
              <View style={[styles.rowIcon, { backgroundColor: theme.colors.primaryLight }]}>
                <Ionicons name="camera" size={19} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Take Photo</Text>
                <Text style={styles.rowDesc}>Capture with your camera</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={theme.colors.inkLight} />
            </Pressable>

            <Pressable style={styles.photoOption} onPress={handlePickFromGallery}>
              <View style={[styles.rowIcon, { backgroundColor: theme.colors.successLight }]}>
                <Ionicons name="images" size={19} color={theme.colors.success} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>Choose from Gallery</Text>
                <Text style={styles.rowDesc}>Pick from your photo library</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={theme.colors.inkLight} />
            </Pressable>

            {profilePhoto && (
              <Pressable style={styles.photoOption} onPress={handleRemovePhoto}>
                <View style={[styles.rowIcon, { backgroundColor: theme.colors.dangerLight }]}>
                  <Ionicons name="trash-outline" size={19} color={theme.colors.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: theme.colors.danger }]}>
                    Remove Photo
                  </Text>
                  <Text style={styles.rowDesc}>Use your initials instead</Text>
                </View>
              </Pressable>
            )}

            <Pressable
              style={styles.cancelFullBtn}
              onPress={() => setShowPhotoModal(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <AppUpdateModal
        visible={showManualUpdateModal}
        updateInfo={manualUpdateInfo}
        onClose={() => setShowManualUpdateModal(false)}
      />
    </SafeAreaView>
  );
}

function MenuRow({
  icon,
  iconBg,
  iconColor,
  title,
  desc,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
  title: string;
  desc: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.72 }]}
      onPress={onPress}
    >
      <View style={[styles.rowIcon, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={18} color={iconColor} />
      </View>
      <View style={styles.rowTextCol}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc} numberOfLines={1}>
          {desc}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.inkLight} />
    </Pressable>
  );
}

function SwitchRow({
  title,
  desc,
  value,
  onValueChange,
}: {
  title: string;
  desc: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.switchRow}>
      <View style={styles.rowTextCol}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
        thumbColor={theme.colors.white}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs,
  },
  headerTitle: { ...theme.typography.display, color: theme.colors.forest, fontSize: 22, flexShrink: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 42,
  },
  heroOuter: {
    borderRadius: 24,
    marginBottom: 16,
    ...theme.shadows.md,
  },
  heroCard: { borderRadius: 24, overflow: "hidden", padding: 18, backgroundColor: theme.colors.forest },
  decoration: { position: "absolute", right: -38, bottom: -48, opacity: 0.12 },
  heroProfileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarWrap: {
    position: "relative",
  },
  avatarImg: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 2.5,
    borderColor: "rgba(255,255,255,0.85)",
  },
  avatarFallback: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    fontSize: 24,
    fontWeight: "800",
    color: theme.colors.white,
  },
  cameraBadge: {
    position: "absolute",
    bottom: 0,
    right: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs,
  },
  heroMetaCol: {
    flex: 1,
    gap: 3,
  },
  heroName: { ...theme.typography.display, fontSize: 22, color: theme.colors.white },
  heroSub: {
    fontSize: 12.5,
    color: "rgba(255,246,238,0.88)",
    fontWeight: "500",
  },
  heroRoleBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: theme.radius.full,
    marginTop: 5,
  },
  heroRoleText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.white,
    letterSpacing: 0.5,
  },
  heroSignInBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: theme.colors.white,
    borderRadius: 14,
    minHeight: 46,
    marginTop: 16,
  },
  heroSignInText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
  },
  quickRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 9,
    marginBottom: 20,
  },
  quickCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 7,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  section: {
    marginBottom: 18,
  },
  sectionLabel: { ...theme.typography.eyebrow, color: theme.colors.primary, marginBottom: 10, paddingHorizontal: 4 },
  groupCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    overflow: "hidden",
    ...theme.shadows.sm,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
    minHeight: 60,
  },
  menuRowInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  rowDesc: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginHorizontal: 14,
  },
  editLink: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  langBlock: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  langPillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  langChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  langChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  langChipText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: theme.colors.ink,
  },
  langChipTextActive: {
    color: theme.colors.white,
    fontWeight: "700",
  },
  addressEditor: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 10,
  },
  addressEditorTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addressEditorLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  gpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
  },
  gpsBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  addressInput: {
    backgroundColor: theme.colors.cream,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: theme.colors.ink,
    minHeight: 72,
    textAlignVertical: "top",
  },
  saveAddrBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: 14,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  saveAddrBtnText: {
    color: theme.colors.white,
    fontSize: 13.5,
    fontWeight: "700",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  checkPill: {
    backgroundColor: theme.colors.accentLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.radius.full,
  },
  checkPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.accentDark,
  },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: theme.colors.dangerLight,
    borderWidth: 1,
    borderColor: theme.colors.dangerBorder,
    marginTop: 4,
  },
  logoutBtnText: {
    fontSize: 14.5,
    fontWeight: "800",
    color: theme.colors.danger,
  },
  loginBtn: {
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
    ...theme.shadows.sm,
  },
  loginBtnText: {
    fontSize: 14.5,
    fontWeight: "800",
    color: theme.colors.white,
  },
  footer: {
    alignItems: "center",
    paddingTop: 24,
    gap: 8,
  },
  footerLogo: {
    width: 28,
    height: 28,
    opacity: 0.75,
  },
  footerText: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    fontWeight: "500",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.48)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 32,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: "center",
    marginBottom: 16,
  },
  signOutBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.dangerLight,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.ink,
    textAlign: "center",
    marginBottom: 6,
  },
  sheetSub: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 18,
  },
  accountChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.colors.cream,
    borderRadius: 16,
    padding: 12,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
  },
  accountAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  accountAvatarText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.white,
  },
  accountName: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  accountEmail: {
    fontSize: 12,
    color: theme.colors.inkMuted,
  },
  sheetActions: {
    flexDirection: "row",
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelFullBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.white,
  },
  couponCard: {
    backgroundColor: theme.colors.cream,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: "dashed",
  },
  couponTag: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: theme.radius.full,
    marginBottom: 6,
  },
  couponTagText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.white,
  },
  couponCode: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: 1,
  },
  couponDesc: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 4,
    lineHeight: 17,
  },
  helpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: theme.colors.cream,
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
  },
  helpIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  helpTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  helpSub: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    marginTop: 1,
  },
  sheetCloseBtn: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  sheetCloseBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.white,
  },
  photoOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    marginBottom: 10,
  },
});
