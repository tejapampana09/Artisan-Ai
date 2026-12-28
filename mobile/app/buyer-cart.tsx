import { useCallback, useEffect, useState } from "react";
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
  const [paymentMode, setPaymentMode] = useState<"COD" | "RAZORPAY">("COD");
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

  const checkAuth = async () => {
    const s = await getSession();
    const guest =
      !s.token || s.token === "guest_buyer_token" || s.user?.email === "guest@artisanai.in";
    setIsGuest(guest);
    if (s.user && !guest) {
      if (s.user.name && s.user.name !== "Guest Explorer") setDeliveryName(s.user.name);
      if (s.user.phone) setDeliveryPhone(s.user.phone);
    }
    try {
      const activeAddr = await getActiveDeliveryAddress();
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

    const s = await getSession();
    const guest =
      !s.token || s.token === "guest_buyer_token" || s.user?.email === "guest@artisanai.in";

    if (guest) {
      setShowLoginModal(true);
      return;
    }

    if (!deliveryAddress.trim()) {
      Alert.alert("Shipping Address", "Please enter your delivery address.");
      return;
    }

    setOrdering(true);
    try {
      // Place order for each item in cart
      const orderIds: string[] = [];
      for (const item of items) {
        const order = await api.placeOrder({
          product_id: item.id,
          quantity: item.quantity,
          delivery_address: deliveryAddress.trim(),
          buyer_name: deliveryName.trim() || undefined,
          buyer_phone: deliveryPhone.trim() || undefined
        });

        if (!order?.order_id) throw new Error("Order confirmation is missing. Check My Orders before retrying.");
        orderIds.push(String(order.order_id));
        // COD is collected on delivery, never verified by a buyer-side request.
        const remaining = await removeFromCart(item.id);
        setItems(remaining);
      }

      await clearCart();
      setItems([]);
      router.replace({
        pathname: "/order-confirmation",
        params: {
          count: String(items.length),
          total: String(grandTotal),
          orderIds: orderIds.join(","),
          paymentMode
        }
      });
    } catch (err: any) {
      Alert.alert("Order Failed", err?.detail || err?.message || "Could not place order.");
    } finally {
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
        <Text style={styles.headerTitle}>Shopping Bag ({items.length})</Text>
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
          <Text style={[styles.clearText, items.length === 0 && { opacity: 0.3 }]}>Clear</Text>
        </Pressable>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Ionicons name="bag-handle-outline" size={48} color={theme.accent} />
          </View>
          <Text style={styles.emptyTitle}>Your Bag is Empty</Text>
          <Text style={styles.emptySub}>
            Discover authentic handcrafted textiles, pottery, and metalwork from certified Indian artisans.
          </Text>
          <Pressable style={styles.exploreBtn} onPress={() => router.replace("/buyer")}>
            <Text style={styles.exploreBtnText}>Explore Marketplace</Text>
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
                          <Text style={styles.outOfStockPillText}>Sold Out</Text>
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
                  <Text style={styles.guestAlertTitle}>Login to Place Order</Text>
                  <View style={styles.guestTag}>
                    <Text style={styles.guestTagText}>Sign In</Text>
                  </View>
                </View>
                <Text style={styles.guestAlertSub}>
                  Sign in to autofill address and receive order delivery updates.
                </Text>
              </View>
              <View style={styles.guestAlertBtn}>
                <Text style={styles.guestAlertBtnText}>Sign In →</Text>
              </View>
            </Pressable>
          )}

          {/* Shipping Address Card */}
          <View style={styles.sectionCard}>
            <View style={[styles.cardHeaderRow, { justifyContent: "space-between" }]}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <Ionicons name="location-outline" size={19} color={theme.accent} style={{ marginRight: 6 }} />
                <Text style={styles.cardTitle}>Delivery Details</Text>
              </View>
              <Pressable
                onPress={handleCartDetectGps}
                disabled={detectingGps}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: "#FAF7F2",
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: 6,
                  borderWidth: 1,
                  borderColor: "#E8DDD2"
                }}
              >
                {detectingGps ? (
                  <ActivityIndicator size="small" color="#9F3C16" style={{ marginRight: 4 }} />
                ) : (
                  <Ionicons name="locate" size={13} color="#9F3C16" style={{ marginRight: 4 }} />
                )}
                <Text style={{ fontSize: 11, fontWeight: "700", color: "#9F3C16" }}>
                  {detectingGps ? "Detecting..." : "GPS Auto-Fill"}
                </Text>
              </Pressable>
            </View>

            <TextInput
              style={styles.inputField}
              placeholder="Recipient Name"
              placeholderTextColor="#9C8D7E"
              value={deliveryName}
              onChangeText={setDeliveryName}
            />
            <TextInput
              style={[styles.inputField, { height: 74, textAlignVertical: "top" }]}
              placeholder="Full Shipping Address (House no, Street, City, Pincode)"
              placeholderTextColor="#9C8D7E"
              value={deliveryAddress}
              onChangeText={setDeliveryAddress}
              multiline
            />
            <TextInput
              style={styles.inputField}
              placeholder="Contact Phone Number"
              placeholderTextColor="#9C8D7E"
              value={deliveryPhone}
              onChangeText={setDeliveryPhone}
              keyboardType="phone-pad"
            />
          </View>

          {/* Payment Method Selector Card */}
          <View style={styles.sectionCard}>
            <View style={styles.cardHeaderRow}>
              <Ionicons name="card-outline" size={19} color={theme.accent} style={{ marginRight: 6 }} />
              <Text style={styles.cardTitle}>Payment Method</Text>
            </View>

            {/* COD Option */}
            <Pressable
              style={[
                styles.paymentOptionRow,
                paymentMode === "COD" && styles.paymentOptionActive
              ]}
              onPress={() => setPaymentMode("COD")}
            >
              <View style={styles.radioOuter}>
                {paymentMode === "COD" && <View style={styles.radioInner} />}
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.paymentOptionTitle}>Cash on Delivery (COD)</Text>
                <Text style={styles.paymentOptionSub}>Pay directly upon receiving your handcrafted package</Text>
              </View>
              <Ionicons name="cash-outline" size={20} color={theme.accent} />
            </Pressable>

            {/* Online UPI / Razorpay Option */}
            <Pressable
              style={[
                styles.paymentOptionRow,
                { opacity: 0.55 },
                paymentMode === "RAZORPAY" && styles.paymentOptionActive
              ]}
              disabled
              accessibilityState={{ disabled: true }}
            >
              <View style={styles.radioOuter}>
                {paymentMode === "RAZORPAY" && <View style={styles.radioInner} />}
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.paymentOptionTitle}>Instant Online Payment</Text>
                <Text style={styles.paymentOptionSub}>Currently unavailable — please use Cash on Delivery</Text>
              </View>
              <Ionicons name="shield-checkmark-outline" size={20} color="#15803D" />
            </Pressable>
          </View>

          {/* Bill Summary Card */}
          <View style={styles.sectionCard}>
            <Text style={[styles.cardTitle, { marginBottom: 12 }]}>Price Breakdown</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Items Subtotal</Text>
              <Text style={styles.summaryValue}>₹{Number(subtotal || 0).toLocaleString("en-IN")}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Artisan Packaging & Insurance</Text>
              <Text style={[styles.summaryValue, { color: "#15803D" }]}>FREE</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Standard Artisan Delivery</Text>
              <Text style={[styles.summaryValue, { color: "#15803D" }]}>FREE</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Amount</Text>
              <Text style={styles.totalValue}>₹{Number(grandTotal || 0).toLocaleString("en-IN")}</Text>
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
                <Text style={styles.checkoutBtnText}>Sign In to Place Order · ₹{Number(grandTotal || 0).toLocaleString("en-IN")}</Text>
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
                  <Text style={styles.checkoutBtnText}>Confirming Order…</Text>
                </View>
              ) : (
                <View style={{ flexDirection: "row", alignItems: "center" }}>
                  <Ionicons name="shield-checkmark" size={18} color="#fff" style={{ marginRight: 8 }} />
                  <Text style={styles.checkoutBtnText}>Place Order · ₹{Number(grandTotal || 0).toLocaleString("en-IN")}</Text>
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

            <Text style={styles.sheetTitle}>Sign In to Place Order</Text>
            <Text style={styles.sheetSubtitle}>
              Please sign in to complete your checkout and receive dispatch updates
            </Text>

            <Text style={styles.sheetDescription}>
              Sign in with your account to verify delivery details, connect directly with master artisans, and receive real-time order status updates.
            </Text>

            {/* Value Props Checklist */}
            <View style={styles.sheetBenefitsBox}>
              <View style={styles.benefitRow}>
                <Ionicons name="checkmark-circle" size={18} color="#15803D" style={{ marginTop: 1 }} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.benefitTitle}>Direct Artisan Fair-Trade</Text>
                  <Text style={styles.benefitSubtitle}>Orders placed directly with registered craft makers</Text>
                </View>
              </View>
              <View style={styles.benefitRow}>
                <Ionicons name="checkmark-circle" size={18} color="#15803D" style={{ marginTop: 1 }} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.benefitTitle}>Order Status Updates & SMS</Text>
                  <Text style={styles.benefitSubtitle}>Real-time dispatch updates and delivery notifications</Text>
                </View>
              </View>
              <View style={styles.benefitRow}>
                <Ionicons name="checkmark-circle" size={18} color="#15803D" style={{ marginTop: 1 }} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.benefitTitle}>Authentic Craft Guarantee</Text>
                  <Text style={styles.benefitSubtitle}>Secure delivery & verified artisan creations</Text>
                </View>
              </View>
            </View>

            {/* Order total pill */}
            <View style={styles.orderSummaryPill}>
              <Text style={styles.orderSummaryLabel}>Cart Total:</Text>
              <Text style={styles.orderSummaryValue}>₹{Number(grandTotal || 0).toLocaleString("en-IN")}</Text>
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
              <Text style={styles.modalPrimaryBtnText}>Sign In to Continue →</Text>
            </Pressable>

            <Pressable
              style={styles.modalSecondaryBtn}
              onPress={() => setShowLoginModal(false)}
            >
              <Text style={styles.modalSecondaryBtnText}>Review Bag</Text>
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
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.3
  },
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
    backgroundColor: "#FBF0EA",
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
    backgroundColor: "#FAF7F2",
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
    backgroundColor: "#FAF7F2",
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
    backgroundColor: "#FAF7F2",
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.ink,
    marginBottom: 10
  },
  paymentOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FAF7F2",
    borderWidth: 1.5,
    borderColor: theme.border,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10
  },
  paymentOptionActive: {
    backgroundColor: "#FBF0EA",
    borderColor: theme.accent
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.accent,
    alignItems: "center",
    justifyContent: "center"
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.accent
  },
  paymentOptionTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.ink
  },
  paymentOptionSub: {
    fontSize: 11,
    color: theme.muted,
    marginTop: 2
  },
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
    backgroundColor: "#FBF0EA",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E8DDD2",
    marginBottom: 16
  },
  guestAlertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FBF0EA",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#DEC0B7"
  },
  guestAlertTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#1C1C1C"
  },
  guestTag: {
    backgroundColor: "#FBF0EA",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#DEC0B7"
  },
  guestTagText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#9F3C16"
  },
  guestAlertSub: {
    fontSize: 12,
    color: "#6E5D52",
    lineHeight: 16
  },
  guestAlertBtn: {
    backgroundColor: "#9F3C16",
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
    backgroundColor: "#FCF9F8",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 36 : 24,
    borderWidth: 1,
    borderColor: "#F2EAE1"
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#D6C8B8",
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
    backgroundColor: "#FBF0EA",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DEC0B7"
  },
  sheetBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#9F3C16",
    letterSpacing: 0.5
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F6F0E8",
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
    backgroundColor: "#FBF0EA",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#DEC0B7"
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
    color: "#9F3C16",
    textAlign: "center",
    marginTop: 3,
    marginBottom: 8
  },
  sheetDescription: {
    fontSize: 13,
    color: "#6E5D52",
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: 8,
    marginBottom: 16
  },
  sheetBenefitsBox: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#F2EAE1",
    marginBottom: 14
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 8
  },
  benefitTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1C1C1C"
  },
  benefitSubtitle: {
    fontSize: 11,
    color: "#6E5D52",
    marginTop: 1
  },
  orderSummaryPill: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#F6F0E8",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14
  },
  orderSummaryLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#6E5D52"
  },
  orderSummaryValue: {
    fontSize: 16,
    fontWeight: "800",
    color: "#9F3C16"
  },
  modalPrimaryBtn: {
    backgroundColor: "#9F3C16",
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
    color: "#6E5D52"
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
