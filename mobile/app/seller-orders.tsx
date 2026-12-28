import { useI18n } from "../src/i18n";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  Pressable,
  ActivityIndicator
} from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { theme } from "../src/theme";
import { ArtisanLogoLoader } from "../src/components";
import {
  Screen,
  Header,
  BottomNavigation,
  Card,
  StatusBadge,
  EmptyState,
  PrimaryButton,
  SecondaryButton,
  OutlineButton
} from "../src/components";
import { useRoleGuard } from "../src/authGuard";

const ORDER_STATUSES = [
  { label: "Confirmed", value: "CONFIRMED", icon: "checkmark-circle-outline", color: theme.colors.info, bg: theme.colors.infoLight },
  { label: "In Production", value: "PROCESSING", icon: "hammer-outline", color: theme.colors.accentDark, bg: theme.colors.accentLight },
  { label: "Dispatched", value: "SHIPPED", icon: "airplane-outline", color: "#3730A3", bg: "#EEF2FF" },
  { label: "Delivered", value: "DELIVERED", icon: "home-outline", color: theme.colors.success, bg: theme.colors.successLight },
  { label: "Cancelled", value: "CANCELLED", icon: "close-circle-outline", color: theme.colors.danger, bg: theme.colors.dangerLight }
];

export default function SellerOrders() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  useRoleGuard("seller");
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "SHIPPED" | "DELIVERED">("ALL");
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [updating, setUpdating] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.orders("seller");
      setOrders(Array.isArray(data) ? data : []);
    } catch (e: any) {
      Alert.alert("Unable to load orders", e?.message || "Please check your network connection.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const handleUpdateStatus = async (newStatus: string) => {
    if (!selectedOrder) return;
    setUpdating(true);
    try {
      await api.updateOrderStatus(selectedOrder.id, newStatus);
      setOrders((prev) =>
        prev.map((o) => (o.id === selectedOrder.id ? { ...o, status: newStatus } : o))
      );
      setSelectedOrder(null);
      Alert.alert("Status Updated", `Order #${selectedOrder.id} is now marked as ${newStatus}.`);
    } catch (e: any) {
      Alert.alert("Update Failed", e?.detail || e?.message || "Could not update status.");
    } finally {
      setUpdating(false);
    }
  };

  const filteredOrders = orders.filter((o) => {
    const st = (o.status || "").toUpperCase();
    if (filter === "ALL") return true;
    if (filter === "PENDING") return st === "PENDING" || st === "PROCESSING" || st === "CONFIRMED";
    if (filter === "SHIPPED") return ["SHIPPED", "IN_TRANSIT", "DISPATCHED"].includes(st);
    if (filter === "DELIVERED") return st === "DELIVERED";
    return true;
  });

  return (
    <Screen scrollable={false} safeArea={true} withBottomNavPadding={true}>
      <Header
        title={tr("Studio orders", "నా ఆర్డర్లు")}
        subtitle={tr(`${orders.length} ${orders.length === 1 ? "order" : "orders"} received`, `${orders.length} ఆర్డర్లు`)}
        showBack={false}
        rightAction={{
          icon: "refresh-outline",
          onPress: fetchOrders
        }}
      />

      {/* Horizontal Filter Tabs */}
      <View style={styles.filterWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {(["ALL", "PENDING", "SHIPPED", "DELIVERED"] as const).map((tab) => {
            const isActive = filter === tab;
            const count = orders.filter((o) => {
              const st = (o.status || "").toUpperCase();
              if (tab === "ALL") return true;
              if (tab === "PENDING") return st === "PENDING" || st === "PROCESSING" || st === "CONFIRMED";
              if (tab === "SHIPPED") return ["SHIPPED", "IN_TRANSIT", "DISPATCHED"].includes(st);
              if (tab === "DELIVERED") return st === "DELIVERED";
              return true;
            }).length;

            return (
              <Pressable
                key={tab}
                style={({ pressed }) => [
                  styles.filterChip,
                  isActive && styles.filterChipActive,
                  pressed && { opacity: 0.85 }
                ]}
                onPress={() => setFilter(tab)}
              >
                <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                  {tr(tab[0] + tab.slice(1).toLowerCase(), { ALL: "అన్నీ", PENDING: "పెండింగ్", SHIPPED: "పంపినవి", DELIVERED: "చేరినవి" }[tab])} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Orders List */}
      <FlatList
        data={filteredOrders}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshing={loading}
        onRefresh={fetchOrders}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          !loading ? (
            <EmptyState
              icon="receipt-outline"
              title={tr("No orders here", "ఆర్డర్లు లేవు")}
              description={
                filter === "ALL"
                  ? tr("New orders will appear here when a buyer places an order.", "కొత్త ఆర్డర్లు ఇక్కడ కనిపిస్తాయి.")
                  : `No orders currently matching the '${filter}' state.`
              }
            />
          ) : (
            <ArtisanLogoLoader fullscreen size={64} />
          )
        }
        renderItem={({ item }) => {
          const total = Number(
            item.total_price ??
            item.total_amount ??
            item.amount ??
            (Number(item.unit_price || 0) * Number(item.quantity || 1))
          );
          const status = (item.status || "CONFIRMED").toUpperCase();

          return (
            <Card style={styles.orderCard}>
              <View style={styles.orderHead}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.orderNumber}>Order #{item.id}</Text>
                  <Text style={styles.orderDate}>
                    {item.created_at
                      ? new Date(item.created_at).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric"
                        })
                      : "Recent Order"}
                  </Text>
                </View>
                <StatusBadge status={status} type="order" />
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Ionicons name="person-outline" size={16} color={theme.colors.inkMuted} />
                <Text style={styles.detailText}>
                  Buyer: <Text style={styles.detailBold}>{item.buyer_name || "Verified Patron"}</Text>
                </Text>
              </View>

              {item.delivery_address ? (
                <View style={styles.detailRow}>
                  <Ionicons name="location-outline" size={16} color={theme.colors.inkMuted} />
                  <Text style={styles.detailText} numberOfLines={2}>
                    {item.delivery_address}
                  </Text>
                </View>
              ) : null}

              <View style={styles.orderFooter}>
                <View>
                  <Text style={styles.payoutLabel}>Total Value</Text>
                  <Text style={styles.payoutValue}>₹{total.toLocaleString("en-IN")}</Text>
                </View>

                <View style={styles.actionButtonGroup}>
                  <SecondaryButton
                    title="Update Status"
                    size="small"
                    icon="swap-horizontal-outline"
                    onPress={() => setSelectedOrder(item)}
                  />
                </View>
              </View>
            </Card>
          );
        }}
      />

      {/* Status Update Modal */}
      <Modal
        visible={!!selectedOrder}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedOrder(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Order #{selectedOrder?.id} Dispatch</Text>
              <Pressable onPress={() => setSelectedOrder(null)} hitSlop={10} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={theme.colors.ink} />
              </Pressable>
            </View>

            <Text style={styles.modalSub}>
              Select the new fulfillment status for this customer's craft order:
            </Text>

            <View style={styles.statusOptions}>
              {ORDER_STATUSES.map((st) => {
                const isSelected = selectedOrder?.status?.toUpperCase() === st.value;
                return (
                  <Pressable
                    key={st.value}
                    style={({ pressed }) => [
                      styles.statusItem,
                      isSelected && styles.statusItemActive,
                      pressed && { opacity: 0.85 }
                    ]}
                    onPress={() => handleUpdateStatus(st.value)}
                    disabled={updating}
                  >
                    <View style={[styles.statusIconBox, { backgroundColor: st.bg }]}>
                      <Ionicons name={st.icon as any} size={20} color={st.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.statusLabel, isSelected && styles.statusLabelActive]}>
                        {st.label}
                      </Text>
                      <Text style={styles.statusCode}>{st.value}</Text>
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={22} color={theme.colors.primary} />
                    ) : (
                      <Ionicons name="chevron-forward" size={16} color={theme.colors.inkMuted} />
                    )}
                  </Pressable>
                );
              })}
            </View>

            {updating && (
              <View style={styles.updatingOverlay}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={styles.updatingText}>Updating order status on server…</Text>
              </View>
            )}

            <OutlineButton
              title="Close"
              style={{ marginTop: 14 }}
              onPress={() => setSelectedOrder(null)}
            />
          </View>
        </View>
      </Modal>

      <BottomNavigation role="seller" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  filterWrap: {
    backgroundColor: theme.colors.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderLight
  },
  filterRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8
  },
  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight
  },
  filterChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    ...theme.shadows.xs
  },
  filterChipText: {
    fontSize: 12,
    color: theme.colors.inkMuted,
    fontWeight: "700"
  },
  filterChipTextActive: {
    color: "#FFFFFF",
    fontWeight: "800"
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
    flexGrow: 1
  },
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 12,
    ...theme.shadows.sm
  },
  orderHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start"
  },
  orderNumber: {
    fontSize: 14.5,
    fontWeight: "800",
    color: theme.colors.ink
  },
  orderDate: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 10
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6
  },
  detailText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    flex: 1
  },
  detailBold: {
    color: theme.colors.ink,
    fontWeight: "700"
  },
  orderFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight
  },
  payoutLabel: {
    fontSize: 10.5,
    fontWeight: "700",
    color: theme.colors.inkMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5
  },
  payoutValue: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"]
  },
  actionButtonGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.5)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xxl,
    borderTopRightRadius: theme.radius.xxl,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: 12,
    paddingBottom: 32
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
    marginBottom: 8
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.cream,
    alignItems: "center",
    justifyContent: "center"
  },
  modalTitle: {
    ...theme.typography.h3,
    color: theme.colors.ink,
    flex: 1
  },
  modalSub: {
    ...theme.typography.bodySmall,
    color: theme.colors.inkMuted,
    marginBottom: 14
  },
  statusOptions: {
    gap: 8
  },
  statusItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    borderRadius: 16,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    gap: 12
  },
  statusItemActive: {
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1.5,
    borderColor: theme.colors.primary
  },
  statusIconBox: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center"
  },
  statusLabel: {
    ...theme.typography.subtitle,
    color: theme.colors.ink
  },
  statusLabelActive: {
    color: theme.colors.primary,
    fontWeight: "700"
  },
  statusCode: {
    fontSize: 11,
    color: theme.colors.inkMuted
  },
  updatingOverlay: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginVertical: 12
  },
  updatingText: {
    ...theme.typography.caption,
    color: theme.colors.primary,
    fontWeight: "600"
  }
});
