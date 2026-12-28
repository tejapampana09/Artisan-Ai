import { useI18n } from "../src/i18n";
import { rememberReceipt } from "../src/checkoutReceipt";
import { useRef, useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Image,
  TextInput,
  ScrollView,
  Alert,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Modal
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { theme } from "../src/theme";
import { ArtisanLogoLoader } from "../src/components";
import { getCart, updateQuantity, removeFromCart, clearCart, syncCartWithLatestStock, CartItem } from "../src/cart";
import { api } from "../src/api";
import { getSession } from "../src/storage";
import { getActiveDeliveryAddress } from "../src/address";
import { useRoleGuard } from "../src/authGuard";
import { BottomNavigation, useAutoHideNav } from "../src/components";

export default function BuyerCart() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("buyer");
  const { navVisible, onScroll, scrollEventThrottle } = useAutoHideNav();
  const [items, setItems] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [ordering, setOrdering] = useState(false);
  const [isGuest, setIsGuest] = useState(true);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [deliveryName, setDeliveryName] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryPhone, setDeliveryPhone] = useState("");
  const placing = useRef(false);
  const [detectingGps, setDetectingGps] = useState(false);

  const refreshCart = async () => {
    let list = await getCart();
    try {
      const allProducts = await api.products();
      if (Array.isArray(allProducts) && allProducts.length > 0) {
        list = await syncCartWithLatestStock(allProducts);
      }
    } catch {}
    setItems(list);
    setLoading(false);
  };

  const checkoutSession = useRef<string | null>(null);
  const checkAuth = async () => {
    const s = await getSession("MARKETPLACE");
    const guest =
      !s.token || s.token === "guest_buyer_token" || s.user?.email === "guest@artisanai.in";
    checkoutSession.current = s.token;
    setIsGuest(guest);
    setDeliveryName("");
    setDeliveryPhone("");
    setDeliveryAddress("");
    if (s.user && !guest) {
      if (s.user.name && s.user.name !== "Guest Explorer") setDeliveryName(s.user.name);
      if (s.user.phone) setDeliveryPhone(s.user.phone);
    }
    try {
      const activeAddr = await getActiveDeliveryAddress();
      if (s.token !== checkoutSession.current) return;
      if (activeAddr) {
        if (activeAddr.name && (!deliveryName || deliveryName === "Guest Explorer")) {
          setDeliveryName(activeAddr.name);
        }
        if (activeAddr.phone && !deliveryPhone) {
          setDeliveryPhone(activeAddr.phone);
        }
        setDeliveryAddress(`${activeAddr.addressLine}${activeAddr.pincode ? `, ${activeAddr.pincode}` : ""}`);
      } else if (s.user?.location) {
        setDeliveryAddress(s.user.location);
      }
    } catch {}
  };

  const handleCartDetectGps = async () => {
    setDetectingGps(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      let lat: number | null = null;
      let lng: number | null = null;

      if (status === "granted") {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        });
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
      }

      if (lat === null || lng === null) {
        Alert.alert(
          "Location Access Required",
          "Please enable location permission to auto-detect your delivery address."
        );
        setDetectingGps(false);
        return;
      }

      let detStreet = "";
      let detCity = "";
      let detDistrict = "";
      let detState = "";
      let detPincode = "";

      try {
        const rev = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        if (rev && rev.length > 0) {
          const item = rev[0];
          detStreet = [item.name, item.street].filter(Boolean).join(", ");
          detDistrict = item.district || item.subregion || "";
          detCity = item.city || "";
          detState = item.region || "";
          detPincode = item.postalCode || "";
        }
      } catch (_) {}

      if (!detPincode || (!detDistrict && !detCity)) {
        try {
          const osmRes = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
            { headers: { "Accept-Language": "en", "User-Agent": "ArtisanAI-Mobile/1.0" } }
          );
          if (osmRes.ok) {
            const data = await osmRes.json();
            const addr = data.address || {};
            if (!detStreet) detStreet = [addr.road || addr.pedestrian || addr.suburb, addr.neighbourhood].filter(Boolean).join(", ");
            if (!detCity) detCity = addr.city || addr.town || addr.village || "";
            if (!detDistrict) detDistrict = addr.state_district || addr.county || detCity || "";
            if (!detState) detState = addr.state || "";
            if (!detPincode) detPincode = addr.postcode || "";
          }
        } catch (_) {}
      }

      const cleanPin = detPincode ? detPincode.replace(/\D/g, "").slice(0, 6) : "";
      const cityDistrict = detCity && detDistrict && detCity !== detDistrict ? `${detCity}, ${detDistrict}` : (detCity || detDistrict);
      const fullAddress = [detStreet, cityDistrict, detState, cleanPin].filter(Boolean).join(", ");

      if (fullAddress) {
        setDeliveryAddress(fullAddress);
      }
      setDetectingGps(false);
    } catch (err) {
      console.warn("GPS error in cart:", err);
      setDetectingGps(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      refreshCart();
      checkAuth();
    }, [])
  );

  const handleUpdateQty = async (id: number, delta: number) => {
    const updated = await updateQuantity(id, delta);
    setItems(updated);
  };

  const handleRemove = async (id: number) => {
    const updated = await removeFromCart(id);
    setItems(updated);
  };

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFee = 0; // Standard free delivery
  const grandTotal = subtotal + deliveryFee;
  const amountDue = grandTotal.toLocaleString("en-IN", { maximumFractionDigits: 2 });

  const handlePlaceOrder = async () => {
    if (items.length === 0) {
      Alert.alert("Empty Cart", "Add some handcrafted products first.");
      return;
    }

    // Guard against out of stock products in bag
    const outOfStockItems = items.filter((item) => item.stock !== undefined && item.stock <= 0);
    if (outOfStockItems.length > 0) {
      Alert.alert(
        "Out of Stock Items in Bag",
        `"${outOfStockItems[0].title}" is currently out of stock. Please remove it from your bag to proceed with checkout.`,
        [{ text: "OK" }]
      );
      return;
    }

    const s = await getSession("MARKETPLACE");
    const guest =
      !s.token || s.token === "guest_buyer_token" || s.user?.email === "guest@artisanai.in";

    if (guest) {
      setShowLoginModal(true);
      return;
    }

    if (s.token !== checkoutSession.current) {
      await checkAuth();
      Alert.alert("Account changed", "Check your delivery details before ordering.");
      return;
    }
    if (!deliveryAddress.trim()) {
      Alert.alert("Shipping Address", "Please enter your delivery address.");
      return;
    }

    if (placing.current) return;
    placing.current = true;
    setOrdering(true);
    try {
      // Place order for each item in cart
      const orderIds: string[] = [];
      let confirmedTotal = 0;
      for (const item of items) {
        const order = await api.placeOrder({
          product_id: item.id,
          quantity: item.quantity,
          delivery_address: deliveryAddress.trim(),
          buyer_name: deliveryName.trim() || undefined,
          buyer_phone: deliveryPhone.trim() || undefined,
          payment_method: "COD"
        }, s.token!);

        if (!order?.order_id) throw new Error("Order confirmation is missing. Check My Orders before retrying.");
        orderIds.push(String(order.order_id));
        confirmedTotal += Number(order.order_total ?? item.price * item.quantity);
        if ((await getSession("MARKETPLACE")).token !== s.token) return;
        // COD is collected on delivery, never verified by a buyer-side request.
        const remaining = await removeFromCart(item.id);
        setItems(remaining);
      }

      if ((await getSession("MARKETPLACE")).token !== s.token) return;
      rememberReceipt(orderIds, confirmedTotal);
      router.replace("/order-confirmation");
    } catch (err: any) {
      Alert.alert("Order Failed", err?.detail || err?.message || "Could not place order.");
    } finally {
      placing.current = false;
      setOrdering(false);
    }
  };

  if (loading) {
    return <ArtisanLogoLoader fullscreen size={68} />;
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.bg} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/buyer");
          }}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={20} color={theme.ink} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("Bag", "బ్యాగ్")} ({items.length})</Text>
        <Pressable
          onPress={() => {
            if (items.length > 0) {
              Alert.alert("Clear Cart", "Remove all items?", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Clear",
                  style: "destructive",
                  onPress: async () => {
                    await clearCart();
                    setItems([]);
                  }
                }
              ]);
            }
          }}
          hitSlop={10}
        >
          <Text style={[styles.clearText, items.length === 0 && { opacity: 0.3 }]}>{tr("Clear", "తొలగించు")}</Text>
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="bag-handle-outline" size={48} color={theme.accent} />
          </View>
          <Text style={styles.emptyTitle}>{tr("Your Bag is Empty", "మీ బ్యాగ్ ఖాళీగా ఉంది")}</Text>
          <Text style={styles.emptySub}>
            {tr("Explore handmade crafts and add your favourites here.", "మీకు నచ్చిన వస్తువులు బ్యాగ్‌లో జోడించండి.")}
          </Text>
          <Pressable style={styles.exploreBtn} onPress={() => router.replace("/buyer")}>
            <Text style={styles.exploreBtnText}>{tr("Explore Marketplace", "వస్తువులు చూడండి")}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
        >
          {/* Out of Stock Warning Banner */}
          {items.some((i) => i.stock !== undefined && i.stock <= 0) && (
            <View style={styles.outOfStockBanner}>
              <Ionicons name="alert-circle" size={20} color="#C62828" style={{ marginRight: 8 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.outOfStockBannerTitle}>Out of Stock Warning</Text>
                <Text style={styles.outOfStockBannerSub}>
                  One or more items in your bag are currently out of stock. Please remove them to proceed with checkout.
                </Text>
              </View>
            </View>
          )}

          {/* Cart Items List */}
          <View style={styles.itemsSection}>
            {items.map((item) => {
              const isOutOfStock = item.stock !== undefined && item.stock <= 0;
              return (
                <View key={item.id} style={[styles.cartCard, isOutOfStock && styles.cartCardOutOfStock]}>
                  <View style={styles.thumbWrapper}>
                    {item.image_url ? (
                      <Image source={{ uri: item.image_url }} style={styles.thumbnail} resizeMode="cover" />
                    ) : (
                      <View style={styles.noThumb}>
                        <Ionicons name="image-outline" size={24} color={theme.border} />
                      </View>
                    )}
                    {isOutOfStock && (
                      <View style={styles.thumbOutOfStockBadge}>
                        <Text style={styles.thumbOutOfStockText}>OUT OF STOCK</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.itemInfo}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                      <Text style={styles.itemCategory}>{item.category || "Handmade"}</Text>
                      {isOutOfStock && (
                        <View style={styles.outOfStockPill}>
                          <Text style={styles.outOfStockPillText}>{tr("Sold Out", "అమ్ముడైంది")}</Text>
                        </View>
                      )}
                    </View>

                    <Text style={[styles.itemTitle, isOutOfStock && { color: "#777" }]} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={[styles.itemPrice, isOutOfStock && { color: "#999" }]}>₹{Number(item.price || 0).toLocaleString("en-IN")}</Text>

                    {/* Quantity and Delete Controls */}
                    <View style={styles.controlsRow}>
                      <View style={[styles.stepper, isOutOfStock && { opacity: 0.5 }]}>
                        <Pressable
                          style={styles.stepBtn}
                          onPress={() => handleUpdateQty(item.id, -1)}
                        >
                          <Ionicons name="remove" size={14} color={theme.ink} />
                        </Pressable>
                        <Text style={styles.qtyText}>{item.quantity}</Text>
                        <Pressable
                          style={styles.stepBtn}
                          onPress={() => {
                            if (isOutOfStock) {
                              Alert.alert("Out of Stock", "This craft is currently sold out and unavailable.");
                              return;
                            }
                            handleUpdateQty(item.id, 1);
                          }}
                        >
                          <Ionicons name="add" size={14} color={theme.ink} />
                        </Pressable>
                      </View>

                      <Pressable
                        style={styles.deleteBtn}
                        onPress={() => handleRemove(item.id)}
                        hitSlop={10}
                      >
                        <Ionicons name="trash-outline" size={18} color="#C62828" />
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>

          {/* Guest Login Alert Banner */}
          {isGuest && (
            <Pressable
              style={styles.guestAlertBanner}
              onPress={() => setShowLoginModal(true)}
            >
              <View style={styles.guestAlertIcon}>
                <Ionicons name="shield-checkmark" size={20} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
                  <Text style={styles.guestAlertTitle}>{tr("Login to Place Order", "ఆర్డర్ కోసం లాగిన్ అవ్వండి")}</Text>
                  <View style={styles.guestTag}>
                    <Text style={styles.guestTagText}>{tr("Sign In", "లాగిన్")}</Text>
                  </View>
                </View>
                <Text style={styles.guestAlertSub}>
                  Sign in to autofill address and receive order delivery updates.
                </Text>
              </View>
              <View style={styles.guestAlertBtn}>
                <Text style={styles.guestAlertBtnText}>{tr("Sign In →", "లాగిన్ →")}</Text>
              </View>
            </Pressable>
          )}

          {/* Shipping Address Card */}
          <View style={styles.sectionCard}>
            <View style={[styles.cardHeaderRow, { justifyContent: "space-between" }]}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons name="location-outline" size={19} color={theme.accent} style={{ marginRight: 6 }} />
                <Text style={styles.cardTitle}>{tr("Delivery Details", "డెలివరీ వివరాలు")}</Text>
              </View>
              <Pressable
                onPress={handleCartDetectGps}
                disabled={detectingGps}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: "#F2F5EF",
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: "#D7E2DB"
                }}
              >
                {detectingGps ? (
                  <ActivityIndicator size="small" color="#006959" style={{ marginRight: 4 }} />
                ) : (
                  <Ionicons name="locate" size={13} color="#006959" style={{ marginRight: 4 }} />
                )}
                <Text style={{ fontSize: 11, fontWeight: "700", color: "#006959" }}>
                  {detectingGps ? "..." : tr("GPS Auto-Fill", "GPS")}
                </Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.inputField}
              placeholder={tr("Recipient name", "పేరు")}
              placeholderTextColor="#6C837E"
              value={deliveryName}
              onChangeText={setDeliveryName}
            />
            <TextInput
              style={[styles.inputField, { height: 74, textAlignVertical: "top" }]}
              placeholder={tr("House no., street, city and PIN", "ఇంటి నంబర్, వీధి, ఊరు, పిన్ కోడ్")}
              placeholderTextColor="#6C837E"
              value={deliveryAddress}
              onChangeText={setDeliveryAddress}
              multiline
            />
            <TextInput
              style={styles.inputField}
              placeholder={tr("Phone number", "ఫోన్ నంబర్")}
              placeholderTextColor="#6C837E"
              value={deliveryPhone}
              onChangeText={setDeliveryPhone}
              keyboardType="phone-pad"
            />
          </View>

          <View style={styles.cod}>
            <Ionicons name="cash-outline" size={26} color={theme.colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{tr("Cash on Delivery (COD)", "డెలివరీపై నగదు (COD)")}</Text>
              <Text style={styles.codNote}>{tr(`Pay ₹${amountDue} in cash when your order arrives.`, `ఆర్డర్ అందుకున్నప్పుడు ₹${amountDue} నగదు చెల్లించండి.`)}</Text>
            </View>
          </View>

          {/* Bill Summary Card */}
          <View style={styles.sectionCard}>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>{tr("Price Breakdown", "ధర వివరాలు")}</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{tr("Items Subtotal", "వస్తువుల ధర")}</Text>
              <Text style={styles.summaryValue}>₹{Number(subtotal || 0).toLocaleString("en-IN")}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{tr("Artisan Packaging & Insurance", "ప్యాకింగ్, బీమా")}</Text>
              <Text style={[styles.summaryValue, { color: "#15803D" }]}>{tr("FREE", "ఉచితం")}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>{tr("Standard Artisan Delivery", "డెలివరీ")}</Text>
              <Text style={[styles.summaryValue, { color: "#15803D" }]}>{tr("FREE", "ఉచితం")}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{tr("Total Amount", "మొత్తం")}</Text>
              <Text style={styles.totalValue}>₹{amountDue}</Text>
            </View>
          </View>

          {/* Checkout Button */}
          {isGuest ? (
            <Pressable
              style={[styles.checkoutBtn, { backgroundColor: theme.colors.primary }]}
              onPress={() => setShowLoginModal(true)}
            >
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons name="log-in-outline" size={20} color="#fff" style={{ marginRight: 8 }} />
                <Text style={styles.checkoutBtnText}>{tr("Sign in", "లాగిన్")} · ₹{amountDue}</Text>
              </View>
            </Pressable>
          ) : (
            <Pressable
              style={[styles.checkoutBtn, ordering && { opacity: 0.7 }]}
              onPress={handlePlaceOrder}
              disabled={ordering}
            >
              {ordering ? (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <ActivityIndicator color="#fff" size="small" style={{ marginRight: 8 }} />
                  <Text style={styles.checkoutBtnText}>{tr("Confirming Order…", "నిర్ధారిస్తున్నాం…")}</Text>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Ionicons name="shield-checkmark" size={18} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.checkoutBtnText}>{tr("Place Order", "ఆర్డర్ చేయండి")} · ₹{amountDue}</Text>
                </View>
              )}
            </Pressable>
          )}
        </ScrollView>
      )}

      {/* Premium Heritage Login to Place Order Bottom Sheet Modal */}
      <Modal
        visible={showLoginModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLoginModal(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowLoginModal(false)}
        >
          <Pressable style={styles.modalSheet} onPress={(e) => e.stopPropagation()}>
            <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeaderRow}>
              <View style={styles.sheetBadge}>
                <Ionicons name="shield-checkmark" size={13} color={theme.colors.primary} />
                <Text style={styles.sheetBadgeText}>CHECKOUT & ORDER</Text>
              </View>
              <Pressable
                style={styles.sheetCloseBtn}
                onPress={() => setShowLoginModal(false)}
                hitSlop={10}
              >
                <Ionicons name="close" size={18} color={theme.colors.inkMuted} />
              </Pressable>
            </View>

            <View style={styles.sheetIconWrapper}>
              <View style={styles.sheetIconCircle}>
                <Ionicons name="bag-check" size={30} color={theme.colors.primary} />
              </View>
            </View>

            <Text style={styles.sheetTitle}>{tr("Sign In to Place Order", "ఆర్డర్ కోసం లాగిన్ అవ్వండి")}</Text>
            <Text style={styles.sheetSubtitle}>
              Sign in to confirm your address and track your order. Pay in cash on delivery.
            </Text>

            {/* Order total pill */}
            <View style={styles.orderSummaryPill}>
              <Text style={styles.orderSummaryLabel}>Cart Total:</Text>
              <Text style={styles.orderSummaryValue}>₹{amountDue}</Text>
            </View>

            {/* Action Buttons */}
            <Pressable
              style={styles.modalPrimaryBtn}
              onPress={() => {
                setShowLoginModal(false);
                router.push({
                  pathname: "/login",
                  params: { role: "buyer", redirect: "/buyer-cart" }
                });
              }}
            >
              <Ionicons name="log-in-outline" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.modalPrimaryBtnText}>{tr("Sign In to Continue →", "లాగిన్ అవ్వండి →")}</Text>
            </Pressable>

            <Pressable
              style={styles.modalSecondaryBtn}
              onPress={() => setShowLoginModal(false)}
            >
              <Text style={styles.modalSecondaryBtnText}>{tr("Review Bag", "బ్యాగ్ చూడండి")}</Text>
            </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <BottomNavigation role="buyer" visible={navVisible} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.bg
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    backgroundColor: theme.colors.bg
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs
  },
  headerTitle: { ...theme.typography.display, color: theme.colors.forest, fontSize: 23, flexShrink: 1 },
  clearText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.accent
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30
  },
  emptyIconCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: "#DFF3EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.ink,
    marginBottom: 8
  },
  emptySub: {
    fontSize: 14,
    color: theme.muted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 26
  },
  exploreBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14
  },
  exploreBtnText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 110
  },
  itemsSection: {
    marginBottom: 16
  },
  cartCard: {
    flexDirection: "row",
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 12
  },
  thumbWrapper: {
    width: 90,
    height: 90,
    borderRadius: 12,
    backgroundColor: "#F2F5EF",
    overflow: "hidden",
    marginRight: 14
  },
  thumbnail: {
    width: "100%",
    height: "100%"
  },
  noThumb: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  itemInfo: {
    flex: 1,
    justifyContent: "space-between"
  },
  itemCategory: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.accent,
    textTransform: "uppercase"
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.ink,
    lineHeight: 18
  },
  itemPrice: {
    fontSize: 15,
    fontWeight: "900",
    color: theme.accent
  },
  controlsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F2F5EF",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border
  },
  stepBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center"
  },
  qtyText: {
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "800",
    color: theme.ink
  },
  deleteBtn: {
    padding: 4
  },
  sectionCard: {
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 16
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.ink
  },
  inputField: {
    backgroundColor: "#F2F5EF",
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.ink,
    marginBottom: 10
  },
  cod: {
    flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18,
    padding: 16, marginBottom: 14, backgroundColor: theme.colors.primaryLight,
  },
  codNote: { fontSize: 13, lineHeight: 19, color: theme.colors.forest, marginTop: 4 },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8
  },
  summaryLabel: {
    fontSize: 13,
    color: theme.muted
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.ink
  },
  divider: {
    height: 1,
    backgroundColor: theme.border,
    marginVertical: 10
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.ink
  },
  totalValue: {
    fontSize: 20,
    fontWeight: "900",
    color: theme.accent
  },
  checkoutBtn: {
    backgroundColor: theme.accent,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    elevation: 2
  },
  checkoutBtnText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800"
  },
  guestAlertBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#DFF3EC",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#D7E2DB",
    marginBottom: 16
  },
  guestAlertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#DFF3EC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#B9DDD2"
  },
  guestAlertTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#1C1C1C"
  },
  guestTag: {
    backgroundColor: "#DFF3EC",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#B9DDD2"
  },
  guestTagText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#006959"
  },
  guestAlertSub: {
    fontSize: 12,
    color: "#536B65",
    lineHeight: 16
  },
  guestAlertBtn: {
    backgroundColor: "#006959",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    marginLeft: 8
  },
  guestAlertBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800"
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 28, 28, 0.6)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: "#F8F8F2",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 36 : 24,
    borderWidth: 1,
    borderColor: "#E5EBE4"
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#BBCEC4",
    alignSelf: "center",
    marginBottom: 16
  },
  sheetHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16
  },
  sheetBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#DFF3EC",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#B9DDD2"
  },
  sheetBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#006959",
    letterSpacing: 0.5
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#EDF2EC",
    alignItems: "center",
    justifyContent: "center"
  },
  sheetIconWrapper: {
    alignItems: "center",
    marginBottom: 12
  },
  sheetIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#DFF3EC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#B9DDD2"
  },
  sheetTitle: {
    fontSize: 21,
    fontWeight: "800",
    color: "#1C1C1C",
    textAlign: "center",
    letterSpacing: -0.3
  },
  sheetSubtitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#006959",
    textAlign: "center",
    marginTop: 3,
    marginBottom: 8
  },
  orderSummaryPill: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#EDF2EC",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14
  },
  orderSummaryLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#536B65"
  },
  orderSummaryValue: {
    fontSize: 16,
    fontWeight: "800",
    color: "#006959"
  },
  modalPrimaryBtn: {
    backgroundColor: "#006959",
    borderRadius: 16,
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    elevation: 3,
    marginBottom: 8
  },
  modalPrimaryBtnText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFFFFF"
  },
  modalSecondaryBtn: {
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center"
  },
  modalSecondaryBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#536B65"
  },
  outOfStockBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FDECEB",
    borderWidth: 1,
    borderColor: "#F5C2C0",
    borderRadius: 14,
    padding: 12,
    marginBottom: 14
  },
  outOfStockBannerTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#C62828"
  },
  outOfStockBannerSub: {
    fontSize: 11,
    color: "#7F1D1D",
    marginTop: 1
  },
  cartCardOutOfStock: {
    borderColor: "#F5C2C0",
    backgroundColor: "#FFFBFB"
  },
  thumbOutOfStockBadge: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(220, 38, 38, 0.9)",
    paddingVertical: 2,
    alignItems: "center"
  },
  thumbOutOfStockText: {
    fontSize: 10.5,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 0.5
  },
  outOfStockPill: {
    backgroundColor: "#FDECEB",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6
  },
  outOfStockPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#C62828"
  }
});
