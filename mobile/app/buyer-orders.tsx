import { useI18n } from "../src/i18n";
import { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  Platform,
  StatusBar,
  Alert,
  Modal,
  TextInput,
  KeyboardAvoidingView
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { theme } from "../src/theme";
import { ArtisanLogoLoader } from "../src/components";
import { useRoleGuard } from "../src/authGuard";
import { BottomNavigation, useAutoHideNav } from "../src/components";

export default function BuyerOrders() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("buyer");
  const { navVisible, onScroll, scrollEventThrottle } = useAutoHideNav();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "DELIVERED">("ALL");

  // Review states
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [targetOrderForReview, setTargetOrderForReview] = useState<any | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewedOrderIds, setReviewedOrderIds] = useState<Set<number>>(new Set());

  const loadOrders = async () => {
    try {
      setLoading(true);
      const data = await api.orders();
      setOrders(data || []);
    } catch (err: any) {
      console.warn("Orders load error:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleOpenReviewModal = (order: any) => {
    setTargetOrderForReview(order);
    setReviewRating(5);
    setReviewComment("");
    setReviewModalVisible(true);
  };

  const handleSubmitReview = async () => {
    if (!targetOrderForReview) return;
    setSubmittingReview(true);
    try {
      await api.submitReview(targetOrderForReview.product_id, {
        rating: reviewRating,
        comment: reviewComment.trim(),
        order_id: targetOrderForReview.id
      });
      setReviewedOrderIds((prev) => new Set([...prev, targetOrderForReview.id]));
      setReviewModalVisible(false);
      Alert.alert(
        "Verified Review Published",
        "Thank you! Your verified customer review has been published directly on this craft's page."
      );
    } catch (err: any) {
      Alert.alert(
        "Review Submission Failed",
        err?.detail || err?.message || "Could not submit review."
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleCancelOrder = (orderId: number) => {
    Alert.alert(
      "Cancel Order",
      `Are you sure you want to cancel Order #${orderId}?`,
      [
        { text: "Keep Order", style: "cancel" },
        {
          text: "Yes, Cancel",
          style: "destructive",
          onPress: async () => {
            try {
              await api.cancelBuyerOrder(orderId);
              setOrders((prev) =>
                prev.map((o) => (o.id === orderId ? { ...o, status: "CANCELLED" } : o))
              );
              Alert.alert("Order Cancelled", `Order #${orderId} has been cancelled.`);
            } catch (err: any) {
              Alert.alert("Cancellation Failed", err?.detail || err?.message || "Could not cancel order.");
            }
          }
        }
      ]
    );
  };

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === "ALL") return true;
    const status = (o.status || "").toUpperCase();
    if (statusFilter === "ACTIVE") return status !== "DELIVERED" && status !== "CANCELLED";
    if (statusFilter === "DELIVERED") return status === "DELIVERED";
    return true;
  });

  const getStatusBadge = (status: string = "CONFIRMED") => {
    const s = status.toUpperCase();
    if (s === "DELIVERED") {
      return { bg: theme.colors.successLight, color: theme.colors.success, label: "Delivered" };
    }
    if (s === "DISPATCHED" || s === "IN_TRANSIT" || s === "SHIPPED") {
      return { bg: "#EEF2FF", color: "#3730A3", label: "In Transit" };
    }
    if (s === "CANCELLED") {
      return { bg: theme.colors.dangerLight, color: theme.colors.danger, label: "Cancelled" };
    }
    return { bg: theme.colors.warningLight, color: theme.colors.warning, label: "Artisan Preparing" };
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.surface} />
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable
          style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.7 }]}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/buyer");
          }}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.ink} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("My Orders", "నా ఆర్డర్లు")}</Text>
        <Pressable
          style={({ pressed }) => [styles.cartIconBtn, pressed && { opacity: 0.7 }]}
          onPress={() => router.push("/buyer-cart")}
          hitSlop={10}
        >
          <Ionicons name="bag-handle-outline" size={20} color={theme.colors.ink} />
        </Pressable>
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterBar}>
        {(["ALL", "ACTIVE", "DELIVERED"] as const).map((tab) => {
          const active = statusFilter === tab;
          return (
            <Pressable
              key={tab}
              style={({ pressed }) => [
                styles.filterTab,
                active && styles.filterTabActive,
                pressed && { opacity: 0.85 }
              ]}
              onPress={() => setStatusFilter(tab)}
            >
              <Text style={[styles.filterTabText, active && styles.filterTabTextActive]}>
                {tab === "ALL" ? tr("All orders", "అన్నీ") : tab === "ACTIVE" ? tr("In progress", "ప్రాసెసింగ్") : tr("Delivered", "చేరినవి")}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading ? (
        <ArtisanLogoLoader fullscreen size={64} />
      ) : (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item, index) => String(item.id ?? index)}
          contentContainerStyle={styles.listContent}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
              onRefresh={() => {
                setRefreshing(true);
                loadOrders();
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="cube-outline" size={40} color={theme.colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>{tr("No orders yet", "ఆర్డర్లు లేవు")}</Text>
              <Text style={styles.emptySub}>
                {tr("Your orders and delivery updates will appear here.", "మీ ఆర్డర్లు, డెలివరీ వివరాలు ఇక్కడ కనిపిస్తాయి.")}
              </Text>
              <Pressable
                style={({ pressed }) => [styles.exploreBtn, pressed && { opacity: 0.9 }]}
                onPress={() => router.replace("/buyer")}
              >
                <Text style={styles.exploreBtnText}>{tr("Browse Artisan Collection", "వస్తువులు చూడండి")}</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => {
            const st = String(item.status || "CONFIRMED").toUpperCase();
            const isCancelled = st === "CANCELLED";
            const badge = getStatusBadge(st);
            const rawTotal = item.total_price ?? item.total_amount ?? item.amount;
            const totalLabel =
              rawTotal != null && !Number.isNaN(Number(rawTotal))
                ? `₹${Number(rawTotal).toLocaleString("en-IN")}`
                : "—";
            const orderDate = item.created_at
              ? new Date(item.created_at).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric"
                })
              : "Recent Order";
            const isDispatched = ["DISPATCHED", "SHIPPED", "IN_TRANSIT", "DELIVERED"].includes(st);
            const isDelivered = st === "DELIVERED";
            const isCrafting = !isCancelled && st !== "PENDING";

            return (
              <View style={styles.orderCard}>
                {/* Order Top Header */}
                <View style={styles.cardTopRow}>
                  <View>
                    <Text style={styles.orderId}>Order #{item.id ?? "—"}</Text>
                    <Text style={styles.orderDate}>{orderDate}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: badge.color }]}>
                      {badge.label}
                    </Text>
                  </View>
                </View>

                {/* Product Summary */}
                <View style={styles.productRow}>
                  <View style={styles.thumbBox}>
                    <Ionicons name="sparkles" size={20} color={theme.colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.product_title || item.title || `Handcrafted Product #${item.product_id || ""}`}
                    </Text>
                    <Text style={styles.qtyText}>Qty: {item.quantity || 1} · Fair Artisan Direct</Text>
                  </View>
                  <Text style={styles.totalPrice}>{totalLabel}</Text>
                </View>

                {/* Tracking Progress Dots */}
                {!isCancelled ? (
                  <View style={styles.trackerContainer}>
                    <View style={styles.trackerStep}>
                      <View style={[styles.stepDot, styles.stepDotDone]} />
                      <Text style={styles.stepLabel}>{tr("Confirmed", "ఖరారు")}</Text>
                    </View>
                    <View style={[styles.trackerLine, isCrafting && styles.trackerLineDone]} />
                    <View style={styles.trackerStep}>
                      <View style={[styles.stepDot, isCrafting && styles.stepDotDone]} />
                      <Text style={styles.stepLabel}>{tr("Crafting", "తయారీలో")}</Text>
                    </View>
                    <View style={[styles.trackerLine, isDispatched && styles.trackerLineDone]} />
                    <View style={styles.trackerStep}>
                      <View style={[styles.stepDot, isDispatched && styles.stepDotDone]} />
                      <Text style={styles.stepLabel}>{tr("Dispatched", "పంపారు")}</Text>
                    </View>
                    <View style={[styles.trackerLine, isDelivered && styles.trackerLineDone]} />
                    <View style={styles.trackerStep}>
                      <View style={[styles.stepDot, isDelivered && styles.stepDotDone]} />
                      <Text style={styles.stepLabel}>{tr("Delivered", "చేరింది")}</Text>
                    </View>
                  </View>
                ) : (
                  <View style={styles.cancelledNotice}>
                    <Ionicons name="close-circle-outline" size={16} color={theme.colors.danger} />
                    <Text style={styles.cancelledNoticeText}>This order was cancelled.</Text>
                  </View>
                )}

                {/* Shipping Location */}
                {item.delivery_address && (
                  <View style={styles.addressRow}>
                    <Ionicons name="location-outline" size={14} color={theme.colors.inkMuted} style={{ marginRight: 5 }} />
                    <Text style={styles.addressText} numberOfLines={1}>
                      Ship to: {item.delivery_address}
                    </Text>
                  </View>
                )}

                {/* Action Buttons */}
                <View style={styles.actionRow}>
                  {["CONFIRMED", "PROCESSING", "PENDING"].includes(st) && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.helpBtn,
                        { borderColor: theme.colors.dangerMuted },
                        pressed && { opacity: 0.75 }
                      ]}
                      onPress={() => handleCancelOrder(item.id)}
                    >
                      <Ionicons name="close-circle-outline" size={14} color={theme.colors.danger} style={{ marginRight: 4 }} />
                      <Text style={[styles.helpBtnText, { color: theme.colors.danger }]}>Cancel Order</Text>
                    </Pressable>
                  )}

                  {isDelivered && (
                    <Pressable
                      style={({ pressed }) => [
                        styles.helpBtn,
                        {
                          borderColor: theme.colors.accentMuted,
                          backgroundColor: reviewedOrderIds.has(item.id)
                            ? theme.colors.surfaceMuted
                            : theme.colors.accentLight
                        },
                        pressed && !reviewedOrderIds.has(item.id) && { opacity: 0.8 }
                      ]}
                      onPress={() => handleOpenReviewModal(item)}
                      disabled={reviewedOrderIds.has(item.id)}
                    >
                      <Ionicons
                        name={reviewedOrderIds.has(item.id) ? "checkmark-circle" : "star"}
                        size={14}
                        color={reviewedOrderIds.has(item.id) ? theme.colors.success : theme.colors.accentDark}
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.helpBtnText,
                          {
                            color: reviewedOrderIds.has(item.id) ? theme.colors.success : theme.colors.accentDark,
                            fontWeight: "800"
                          }
                        ]}
                      >
                        {reviewedOrderIds.has(item.id) ? "Reviewed" : "Write Review"}
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    style={({ pressed }) => [styles.helpBtn, pressed && { opacity: 0.75 }]}
                    onPress={() => router.push("/buyer-assistant")}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={14} color={theme.colors.primary} style={{ marginRight: 4 }} />
                    <Text style={styles.helpBtnText}>Order Assistant</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.reorderBtn, pressed && { opacity: 0.9 }]}
                    onPress={() => router.push("/buyer")}
                  >
                    <Text style={styles.reorderBtnText}>Buy Again</Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Verified Review Submission Modal */}
      <Modal
        visible={reviewModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReviewModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Ionicons name="star" size={20} color={theme.colors.accent} />
                <Text style={styles.modalTitle}>Rate & Review Craft</Text>
              </View>
              <Pressable onPress={() => setReviewModalVisible(false)} hitSlop={10} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={theme.colors.ink} />
              </Pressable>
            </View>

            <Text style={styles.modalSub}>
              Share your experience as a verified collector of{" "}
              <Text style={{ fontWeight: "800", color: theme.colors.ink }}>
                {targetOrderForReview?.product_title || "this handcrafted item"}
              </Text>
              :
            </Text>

            <View style={styles.starRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  onPress={() => setReviewRating(star)}
                  style={styles.starPressable}
                  hitSlop={8}
                >
                  <Ionicons
                    name={star <= reviewRating ? "star" : "star-outline"}
                    size={36}
                    color={theme.colors.accent}
                  />
                </Pressable>
              ))}
            </View>

            <Text style={styles.ratingText}>
              {reviewRating === 5
                ? "5 / 5 · Exceptional Masterpiece"
                : reviewRating === 4
                ? "4 / 5 · Very High Quality"
                : reviewRating === 3
                ? "3 / 5 · Good Authentic Craft"
                : reviewRating === 2
                ? "2 / 5 · Needs Improvement"
                : "1 / 5 · Disappointed"}
            </Text>

            <TextInput
              style={styles.commentInput}
              placeholder="What did you love about the craft, texture, materials, or artisan's packaging?..."
              placeholderTextColor={theme.colors.inkLight}
              multiline
              numberOfLines={4}
              value={reviewComment}
              onChangeText={setReviewComment}
              textAlignVertical="top"
            />

            <View style={styles.modalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.submitReviewBtn,
                  submittingReview && { opacity: 0.7 },
                  pressed && !submittingReview && { opacity: 0.9 }
                ]}
                onPress={handleSubmitReview}
                disabled={submittingReview}
              >
                {submittingReview ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitReviewBtnText}>Publish Verified Review</Text>
                )}
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.cancelReviewBtn, pressed && { opacity: 0.75 }]}
                onPress={() => setReviewModalVisible(false)}
                disabled={submittingReview}
              >
                <Text style={styles.cancelReviewBtnText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <BottomNavigation role="buyer" visible={navVisible} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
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
  cartIconBtn: {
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
  headerTitle: { ...theme.typography.display, color: theme.colors.forest, fontSize: 22, flexShrink: 1 },
  filterBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight
  },
  filterTab: {
    flex: 1,
    minHeight: 38,
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: theme.radius.full,
    alignItems: "center",
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    ...theme.shadows.xs
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.inkMuted
  },
  filterTabTextActive: {
    color: "#FFFFFF"
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13.5,
    color: theme.colors.inkMuted
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 110,
    flexGrow: 1
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 60,
    paddingHorizontal: 24
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16
  },
  emptyTitle: { ...theme.typography.display, color: theme.colors.forest, fontSize: 22, flexShrink: 1, textAlign: "center", marginVertical: 10 },
  emptySub: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 22
  },
  exploreBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 22,
    minHeight: 48,
    justifyContent: "center",
    borderRadius: 14,
    ...theme.shadows.sm
  },
  exploreBtnText: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 14
  },
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 14,
    ...theme.shadows.sm
  },
  cardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight
  },
  orderId: {
    fontSize: 14.5,
    fontWeight: "800",
    color: theme.colors.ink
  },
  orderDate: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.full
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "700"
  },
  productRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14
  },
  thumbBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
    marginBottom: 3
  },
  qtyText: {
    fontSize: 12,
    color: theme.colors.inkMuted
  },
  totalPrice: {
    fontSize: 16.5,
    fontWeight: "800",
    color: theme.colors.primary,
    marginLeft: 10,
    fontVariant: ["tabular-nums"]
  },
  trackerContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 12,
    borderRadius: 14,
    marginBottom: 12
  },
  trackerStep: {
    alignItems: "center"
  },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.border,
    marginBottom: 4
  },
  stepDotDone: {
    backgroundColor: theme.colors.primary
  },
  stepLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.colors.inkMuted
  },
  trackerLine: {
    flex: 1,
    height: 2,
    backgroundColor: theme.colors.border,
    marginHorizontal: 4,
    marginTop: -14
  },
  trackerLineDone: {
    backgroundColor: theme.colors.primary
  },
  cancelledNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.colors.dangerLight,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12
  },
  cancelledNoticeText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.danger
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14
  },
  addressText: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    flex: 1
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    gap: 8
  },
  helpBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    minHeight: 38,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface
  },
  helpBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.primary
  },
  reorderBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    minHeight: 38,
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 12
  },
  reorderBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#FFFFFF"
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.55)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xxl,
    borderTopRightRadius: theme.radius.xxl,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 36 : 24,
    maxHeight: "88%"
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.border,
    alignSelf: "center",
    marginBottom: 14
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.cream,
    alignItems: "center",
    justifyContent: "center"
  },
  modalTitle: { ...theme.typography.display, color: theme.colors.forest, fontSize: 22, flexShrink: 1, marginBottom: 8 },
  modalSub: {
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    lineHeight: 20,
    marginBottom: 16
  },
  starRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginBottom: 10
  },
  starPressable: {
    padding: 4
  },
  ratingText: {
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.ink,
    marginBottom: 16
  },
  commentInput: {
    backgroundColor: theme.colors.cream,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    fontSize: 13.5,
    color: theme.colors.ink,
    minHeight: 96,
    marginBottom: 18
  },
  modalActions: {
    gap: 10
  },
  submitReviewBtn: {
    backgroundColor: theme.colors.primary,
    minHeight: 48,
    justifyContent: "center",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    ...theme.shadows.sm
  },
  submitReviewBtnText: {
    color: "#FFFFFF",
    fontSize: 14.5,
    fontWeight: "800"
  },
  cancelReviewBtn: {
    paddingVertical: 12,
    minHeight: 46,
    justifyContent: "center",
    borderRadius: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.cream
  },
  cancelReviewBtnText: {
    color: theme.colors.inkMuted,
    fontSize: 13.5,
    fontWeight: "700"
  }
});
