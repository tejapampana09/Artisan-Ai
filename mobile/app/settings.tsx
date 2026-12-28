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

const LANGUAGES: { label: string; code: AppLanguage }[] = [
  { label: "English", code: "en" },
  { label: "తెలుగు", code: "te" },
  { label: "हिन्दी", code: "hi" },
  { label: "தமிழ்", code: "ta" },
  { label: "বাংলা", code: "bn" },
];

export default function SettingsScreen() {
  const resetSessionScreen = useSessionNavigation();
  const { language, setLanguage, t } = useI18n();
  const [session, setSession] = useState<{
    token: string | null;
    domain: "STUDIO" | "MARKETPLACE" | null;
    user: any;
  }>({ token: null, domain: null, user: null });

  const [savedAddress, setSavedAddress] = useState("");
  const [editingAddress, setEditingAddress] = useState(false);
  const [tempAddress, setTempAddress] = useState("");
  const [detectingGps, setDetectingGps] = useState(false);

  const [orderNotifs, setOrderNotifs] = useState(true);
  const [promoNotifs, setPromoNotifs] = useState(true);
  const [aiTipsNotifs, setAiTipsNotifs] = useState(true);

  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showCouponsModal, setShowCouponsModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);

  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [manualUpdateInfo, setManualUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [showManualUpdateModal, setShowManualUpdateModal] = useState(false);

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

  useFocusEffect(
    useCallback(() => {
      loadSettings();
    }, [])
  );

  const handlePickFromGallery = async () => {
    setShowPhotoModal(false);
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Required", "Allow gallery access to choose a photo.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets?.length) {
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
        Alert.alert("Permission Required", "Allow camera access to take a photo.");
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!res.canceled && res.assets?.length) {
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

  const handleSaveAddress = async () => {
    if (!tempAddress.trim()) {
      Alert.alert("Address Empty", "Please enter a valid delivery address.");
      return;
    }
    const clean = tempAddress.trim();
    setSavedAddress(clean);
    await setDeliveryLine(clean);
    setEditingAddress(false);
  };

  const handleDetectGps = async () => {
    setDetectingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Required", "Allow location access to auto-fill address.");
        return;
      }
      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude: lat, longitude: lng } = loc.coords;

      let street = "";
      let district = "";
      let city = "";
      let state = "";
      let pin = "";

      try {
        const rev = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (rev?.length) {
          const item = rev[0];
          street = [item.name, item.street].filter(Boolean).join(", ");
          district = item.district || item.subregion || "";
          city = item.city || "";
          state = item.region || "";
          pin = item.postalCode || "";
        }
      } catch {}

      if (!pin || (!district && !city)) {
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            { headers: { "Accept-Language": "en", "User-Agent": "ArtisanAI-Mobile/1.0" } }
          );
          if (res.ok) {
            const data = await res.json();
            const addr = data.address || {};
            if (!street)
              street = [addr.road || addr.pedestrian || addr.suburb, addr.neighbourhood]
                .filter(Boolean)
                .join(", ");
            if (!city) city = addr.city || addr.town || addr.village || "";
            if (!district) district = addr.state_district || addr.county || city || "";
            if (!state) state = addr.state || "";
            if (!pin) pin = addr.postcode || "";
          }
        } catch {}
      }

      const cleanPin = pin ? pin.replace(/\D/g, "").slice(0, 6) : "";
      const cityDistrict = city && district && city !== district ? `${city}, ${district}` : city || district;
      const fullAddress = [street, cityDistrict, state, cleanPin].filter(Boolean).join(", ");
      if (fullAddress) setTempAddress(fullAddress);
    } finally {
      setDetectingGps(false);
    }
  };

  const toggleNotif = async (key: "order" | "promo" | "aiTips", val: boolean) => {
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

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    const res = await checkForAppUpdate(false);
    setCheckingUpdate(false);
    if (res.unavailable) {
      Alert.alert("Update check unavailable", "Check your connection and try again.");
    } else if (res.hasUpdate && res.updateInfo) {
      setManualUpdateInfo(res.updateInfo);
      setShowManualUpdateModal(true);
    } else {
      Alert.alert(
        language === "te" ? "తాజా వెర్షన్!" : "Up to Date",
        language === "te"
          ? "మీరు Artisan AI తాజా వెర్షన్‌ను ఉపయోగిస్తున్నారు."
          : "You are using the latest version of Artisan AI."
      );
    }
  };

  const isLoggedIn = Boolean(
    session.token && session.token !== "guest_buyer_token" && session.user
  );
  const user = session.user;
  const isSeller = session.domain === "STUDIO";
  const displayName = isLoggedIn
    ? user?.full_name || user?.name || (isSeller ? "Artisan" : "Buyer")
    : language === "te"
    ? "అతిథి"
    : "Guest";
  const subtitle = isLoggedIn
    ? user?.email || user?.phone || (isSeller ? "Artisan Studio" : "Buyer")
    : language === "te"
    ? "ఆర్డర్ల కోసం లాగిన్ అవ్వండి"
    : "Sign in to manage orders";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .map((w: string) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const activeLangLabel =
    LANGUAGES.find((l) => l.code === language)?.label || "English";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.bg} />

      {/* Minimal Header */}
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace(isSeller ? "/seller" : "/buyer");
          }}
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
          hitSlop={8}
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.ink} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {language === "te" ? "సెట్టింగ్స్" : "Settings"}
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Clean Profile Card */}
        <View style={styles.profileCard}>
          <Pressable
            onPress={() => (isLoggedIn ? setShowPhotoModal(true) : router.push("/login"))}
            style={styles.avatarWrap}
            accessibilityLabel="Change profile picture"
          >
            {profilePhoto ? (
              <Image source={{ uri: profilePhoto }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarText}>{initials || "A"}</Text>
              </View>
            )}
            {isLoggedIn && (
              <View style={styles.cameraDot}>
                <Ionicons name="camera" size={11} color={theme.colors.white} />
              </View>
            )}
          </Pressable>

          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.profileSub} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>

          {isLoggedIn ? (
            <View style={styles.roleTag}>
              <Text style={styles.roleTagText}>
                {isSeller ? "Studio" : "Buyer"}
              </Text>
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.signInPill, pressed && { opacity: 0.85 }]}
              onPress={() => router.push("/login")}
            >
              <Text style={styles.signInPillText}>
                {language === "te" ? "లాగిన్" : "Sign in"}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Account Group */}
        <Text style={styles.groupLabel}>
          {language === "te" ? "ఖాతా" : "Account"}
        </Text>
        <View style={styles.card}>
          <SettingRow
            icon="receipt-outline"
            label={t("orders")}
            onPress={() => router.push(isSeller ? "/seller-orders" : "/buyer-orders")}
          />
          <Divider />
          <SettingRow
            icon={isSeller ? "cube-outline" : "heart-outline"}
            label={isSeller ? t("creations") : t("saved")}
            onPress={() => router.push(isSeller ? "/seller-products" : "/buyer-wishlist")}
          />
          <Divider />
          <SettingRow
            icon="location-outline"
            label={t("savedDeliveryAddress")}
            value={savedAddress ? (editingAddress ? "Close" : "Edit") : "Add"}
            onPress={() => setEditingAddress((v) => !v)}
            hideChevron
          />
          {editingAddress && (
            <View style={styles.addressBox}>
              <View style={styles.addressBoxHead}>
                <Text style={styles.addressHint}>
                  {language === "te" ? "డెలివరీ చిరునామా" : "Address details"}
                </Text>
                <Pressable
                  onPress={handleDetectGps}
                  disabled={detectingGps}
                  style={styles.gpsPill}
                >
                  {detectingGps ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <Ionicons name="locate-outline" size={14} color={theme.colors.primary} />
                  )}
                  <Text style={styles.gpsText}>
                    {detectingGps ? "Detecting…" : "Use GPS"}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                style={styles.addressInput}
                value={tempAddress}
                onChangeText={setTempAddress}
                placeholder="House No, Street, City, PIN"
                placeholderTextColor={theme.colors.inkLight}
                multiline
              />
              <Pressable
                style={({ pressed }) => [styles.saveBtn, pressed && { opacity: 0.9 }]}
                onPress={handleSaveAddress}
              >
                <Text style={styles.saveBtnText}>
                  {language === "te" ? "సేవ్ చేయి" : "Save address"}
                </Text>
              </Pressable>
            </View>
          )}
          <Divider />
          <SettingRow
            icon="language-outline"
            label={t("appLanguage")}
            value={activeLangLabel}
            onPress={() => setShowLanguageModal(true)}
          />
          <Divider />
          {isSeller ? (
            <SettingRow
              icon="trending-up-outline"
              label={language === "te" ? "మార్కెట్ వివరాలు" : "Business insights"}
              onPress={() => router.push("/seller-business")}
            />
          ) : (
            <>
              <SettingRow
                icon="pricetag-outline"
                label={language === "te" ? "ఆఫర్లు & కూపన్లు" : "Offers & coupons"}
                onPress={() => setShowCouponsModal(true)}
              />
              <Divider />
              <SettingRow
                icon="storefront-outline"
                label={t("sellAsArtisan")}
                onPress={() =>
                  router.push({ pathname: "/login", params: { role: "seller" } })
                }
              />
            </>
          )}
        </View>

        {/* Notifications Group */}
        <Text style={styles.groupLabel}>
          {language === "te" ? "నోటిఫికేషన్లు" : "Notifications"}
        </Text>
        <View style={styles.card}>
          <ToggleRow
            label={language === "te" ? "ఆర్డర్ అప్‌డేట్లు" : "Order updates"}
            value={orderNotifs}
            onValueChange={(v) => toggleNotif("order", v)}
          />
          <Divider />
          <ToggleRow
            label={language === "te" ? "కొత్త ఆఫర్లు" : "Offers & new arrivals"}
            value={promoNotifs}
            onValueChange={(v) => toggleNotif("promo", v)}
          />
          <Divider />
          <ToggleRow
            label={language === "te" ? "కళా సూచనలు" : "Craft & care tips"}
            value={aiTipsNotifs}
            onValueChange={(v) => toggleNotif("aiTips", v)}
          />
        </View>

        {/* Support Group */}
        <Text style={styles.groupLabel}>
          {language === "te" ? "సహాయం & యాప్" : "Support & App"}
        </Text>
        <View style={styles.card}>
          <SettingRow
            icon="help-circle-outline"
            label={language === "te" ? "సహాయం" : "Help & support"}
            onPress={() => setShowHelpModal(true)}
          />
          <Divider />
          <SettingRow
            icon="shield-checkmark-outline"
            label={language === "te" ? "గోప్యతా విధానం" : "Privacy & terms"}
            onPress={() =>
              Alert.alert(
                "Privacy Policy",
                "Android protects your sign-in token with secure storage. Saved addresses, your bag and offline listings use local app storage. Sign out before sharing this device."
              )
            }
          />
          <Divider />
          <Pressable
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
            onPress={handleCheckUpdate}
            disabled={checkingUpdate}
          >
            <Ionicons
              name="refresh-outline"
              size={20}
              color={theme.colors.inkMuted}
              style={styles.rowIcon}
            />
            <Text style={styles.rowLabel}>
              {language === "te" ? "యాప్ అప్‌డేట్" : "Check for updates"}
            </Text>
            {checkingUpdate ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Text style={styles.rowValue}>v{CURRENT_APP_VERSION}</Text>
            )}
          </Pressable>
        </View>

        {/* Sign Out */}
        {isLoggedIn && (
          <Pressable
            style={({ pressed }) => [styles.signOutBtn, pressed && { opacity: 0.8 }]}
            onPress={() => setShowSignOutModal(true)}
          >
            <Ionicons name="log-out-outline" size={18} color={theme.colors.danger} />
            <Text style={styles.signOutText}>
              {language === "te" ? "లాగ్ అవుట్" : "Sign out"}
            </Text>
          </Pressable>
        )}

        <Text style={styles.versionFoot}>Artisan AI · v{CURRENT_APP_VERSION}</Text>
      </ScrollView>

      {/* Language Picker Sheet */}
      <Modal
        visible={showLanguageModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLanguageModal(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setShowLanguageModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>{t("appLanguage")}</Text>
            {LANGUAGES.map((item) => {
              const active = language === item.code;
              return (
                <Pressable
                  key={item.code}
                  style={[styles.langItem, active && styles.langItemActive]}
                  onPress={async () => {
                    await setLanguage(item.code);
                    setShowLanguageModal(false);
                  }}
                >
                  <Text style={[styles.langText, active && styles.langTextActive]}>
                    {item.label}
                  </Text>
                  {active && (
                    <Ionicons name="checkmark" size={20} color={theme.colors.primary} />
                  )}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Sign Out Modal */}
      <Modal
        visible={showSignOutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSignOutModal(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setShowSignOutModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Sign out?</Text>
            <Text style={styles.sheetSub}>
              You will need to sign in again to view orders and saved items.
            </Text>
            <View style={styles.sheetActions}>
              <Pressable
                style={styles.cancelBtn}
                onPress={() => setShowSignOutModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.dangerBtn}
                onPress={async () => {
                  setShowSignOutModal(false);
                  await clearSession();
                  setSession({ token: null, domain: null, user: null });
                  resetSessionScreen("/buyer");
                }}
              >
                <Text style={styles.dangerBtnText}>Sign out</Text>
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
          style={styles.backdrop}
          onPress={() => setShowCouponsModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Offers & Coupons</Text>
            <View style={styles.couponItem}>
              <Text style={styles.couponCode}>HERITAGE15</Text>
              <Text style={styles.couponDesc}>
                15% off Kalamkari & Kondapalli crafts above ₹1,000
              </Text>
            </View>
            <View style={styles.couponItem}>
              <Text style={styles.couponCode}>ONDCFREESHIP</Text>
              <Text style={styles.couponDesc}>
                Free shipping on direct artisan dispatched orders
              </Text>
            </View>
            <Pressable
              style={styles.saveBtn}
              onPress={() => setShowCouponsModal(false)}
            >
              <Text style={styles.saveBtnText}>Done</Text>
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
          style={styles.backdrop}
          onPress={() => setShowHelpModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Help & Support</Text>
            <View style={styles.helpRow}>
              <Ionicons name="mail-outline" size={18} color={theme.colors.primary} />
              <Text style={styles.helpText}>support@artisanai.in</Text>
            </View>
            <View style={styles.helpRow}>
              <Ionicons name="call-outline" size={18} color={theme.colors.primary} />
              <Text style={styles.helpText}>1800-ARTISAN (9 AM – 8 PM IST)</Text>
            </View>
            <Pressable
              style={styles.saveBtn}
              onPress={() => setShowHelpModal(false)}
            >
              <Text style={styles.saveBtnText}>Close</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Profile Photo Modal */}
      <Modal
        visible={showPhotoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPhotoModal(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setShowPhotoModal(false)}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            <Text style={styles.sheetTitle}>Profile Photo</Text>
            <Pressable style={styles.langItem} onPress={handleTakePhoto}>
              <Text style={styles.langText}>Take photo</Text>
              <Ionicons name="camera-outline" size={20} color={theme.colors.inkMuted} />
            </Pressable>
            <Pressable style={styles.langItem} onPress={handlePickFromGallery}>
              <Text style={styles.langText}>Choose from gallery</Text>
              <Ionicons name="images-outline" size={20} color={theme.colors.inkMuted} />
            </Pressable>
            {profilePhoto && (
              <Pressable style={styles.langItem} onPress={handleRemovePhoto}>
                <Text style={[styles.langText, { color: theme.colors.danger }]}>
                  Remove photo
                </Text>
                <Ionicons name="trash-outline" size={20} color={theme.colors.danger} />
              </Pressable>
            )}
            <Pressable
              style={[styles.cancelBtn, { marginTop: 10, flex: 0 }]}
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

function SettingRow({
  icon,
  label,
  value,
  onPress,
  hideChevron = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
  hideChevron?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.65 }]}
      onPress={onPress}
    >
      <Ionicons name={icon} size={20} color={theme.colors.inkMuted} style={styles.rowIcon} />
      <Text style={styles.rowLabel} numberOfLines={1}>
        {label}
      </Text>
      {value ? <Text style={styles.rowValue}>{value}</Text> : null}
      {!hideChevron && (
        <Ionicons name="chevron-forward" size={17} color={theme.colors.inkLight} />
      )}
    </Pressable>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { marginLeft: 0 }]} numberOfLines={1}>
        {label}
      </Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
        thumbColor={theme.colors.white}
      />
    </View>
  );
}

function Divider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: theme.colors.ink,
    letterSpacing: -0.4,
  },
  scroll: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 16,
    marginBottom: 22,
  },
  avatarWrap: {
    position: "relative",
  },
  avatarImg: {
    width: 54,
    height: 54,
    borderRadius: 27,
  },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  cameraDot: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: theme.colors.forest,
    borderWidth: 2,
    borderColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    fontSize: 17,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  profileSub: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    marginTop: 2,
  },
  roleTag: {
    backgroundColor: theme.colors.cream,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  roleTagText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.forest,
  },
  signInPill: {
    backgroundColor: theme.colors.forest,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  signInPillText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.white,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    marginLeft: 6,
    marginBottom: 8,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 20,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 54,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowIcon: {
    width: 24,
    marginRight: 12,
  },
  rowLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "500",
    color: theme.colors.ink,
  },
  rowValue: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    marginRight: 6,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginLeft: 16,
    marginRight: 16,
  },
  addressBox: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  addressBoxHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addressHint: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    fontWeight: "600",
  },
  gpsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  gpsText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.primary,
  },
  addressInput: {
    backgroundColor: theme.colors.cream,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.ink,
    minHeight: 68,
    textAlignVertical: "top",
  },
  saveBtn: {
    backgroundColor: theme.colors.forest,
    borderRadius: 12,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: {
    color: theme.colors.white,
    fontSize: 14.5,
    fontWeight: "700",
  },
  signOutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 50,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.dangerBorder,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 15,
    fontWeight: "600",
    color: theme.colors.danger,
  },
  versionFoot: {
    textAlign: "center",
    fontSize: 12,
    color: theme.colors.inkLight,
    marginTop: 18,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(16, 63, 57, 0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: theme.colors.ink,
    marginBottom: 12,
  },
  sheetSub: {
    fontSize: 14,
    color: theme.colors.inkMuted,
    lineHeight: 20,
    marginBottom: 18,
  },
  sheetActions: {
    flexDirection: "row",
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.colors.cream,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: theme.colors.ink,
  },
  dangerBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: theme.colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerBtnText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.white,
  },
  langItem: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 50,
    paddingHorizontal: 14,
    borderRadius: 12,
    marginBottom: 6,
    backgroundColor: theme.colors.bg,
  },
  langItemActive: {
    backgroundColor: theme.colors.primaryLight,
  },
  langText: {
    fontSize: 15,
    fontWeight: "500",
    color: theme.colors.ink,
  },
  langTextActive: {
    fontWeight: "700",
    color: theme.colors.primary,
  },
  couponItem: {
    backgroundColor: theme.colors.bg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  couponCode: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.forest,
    letterSpacing: 0.8,
  },
  couponDesc: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    marginTop: 4,
  },
  helpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight,
    marginBottom: 6,
  },
  helpText: {
    fontSize: 14.5,
    color: theme.colors.ink,
    fontWeight: "500",
  },
});
