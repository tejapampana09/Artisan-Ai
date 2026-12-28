import { View, Text, StyleSheet, Pressable, ScrollView, StatusBar } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../src/theme";

export default function OrderConfirmation() {
  const params = useLocalSearchParams<{
    count?: string;
    total?: string;
    orderIds?: string;
    paymentMode?: string;
  }>();
  const count = Math.max(1, Number(params.count || 1));
  const total = Number(params.total || 0);
  const orderIds = params.orderIds?.split(",").filter(Boolean) || [];
  const paymentMode = params.paymentMode === "RAZORPAY" ? "Online Paid (Razorpay)" : "Cash on Delivery (COD)";

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.background} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.successRing}>
          <View style={styles.successCircle}>
            <Ionicons name="checkmark" size={44} color="#FFFFFF" />
          </View>
        </View>
        <Text style={styles.eyebrow}>ORDER CONFIRMED</Text>
        <Text style={styles.title}>Your craft order is confirmed</Text>
        <Text style={styles.subtitle}>
          The artisan has received your order. We will keep you updated as it moves to dispatch.
        </Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Orders placed</Text>
            <Text style={styles.summaryValue}>{count} Handcrafted {count === 1 ? "Item" : "Items"}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Total Amount</Text>
            <Text style={[styles.summaryValue, styles.totalAccent]}>
              ₹{Math.round(total).toLocaleString("en-IN")}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Payment Mode</Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
              <Ionicons
                name={params.paymentMode === "RAZORPAY" ? "shield-checkmark" : "cash-outline"}
                size={15}
                color={params.paymentMode === "RAZORPAY" ? theme.colors.success : theme.colors.primary}
                style={{ marginRight: 5 }}
              />
              <Text style={[styles.summaryValue, { fontSize: 13 }]} numberOfLines={1}>
                {paymentMode}
              </Text>
            </View>
          </View>
          {orderIds.length > 0 ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.orderIdLabel}>Order ID{orderIds.length > 1 ? "s" : ""}</Text>
              <Text style={styles.orderIds}>{orderIds.join("  ·  ")}</Text>
            </>
          ) : null}
        </View>

        <View style={styles.timelineCard}>
          <View style={styles.timelineRow}>
            <Ionicons name="checkmark-circle" size={22} color={theme.colors.success} />
            <View style={styles.timelineText}>
              <Text style={styles.timelineTitle}>Order confirmed</Text>
              <Text style={styles.timelineSub}>Your order is safely recorded</Text>
            </View>
          </View>
          <View style={styles.timelineRow}>
            <Ionicons name="time-outline" size={22} color={theme.colors.primary} />
            <View style={styles.timelineText}>
              <Text style={styles.timelineTitle}>Artisan dispatch next</Text>
              <Text style={styles.timelineSub}>Track updates from My Orders</Text>
            </View>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] }]}
          onPress={() => router.replace("/buyer-orders")}
        >
          <Ionicons name="receipt-outline" size={19} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>View My Orders</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.secondaryButton, pressed && { opacity: 0.7 }]}
          onPress={() => router.replace("/buyer")}
        >
          <Text style={styles.secondaryButtonText}>Continue Shopping</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background
  },
  content: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  successRing: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: theme.colors.successLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20
  },
  successCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.success,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.md
  },
  eyebrow: {
    color: theme.colors.primary,
    fontSize: 11.5,
    fontWeight: "800",
    letterSpacing: 1.5,
    marginBottom: 8
  },
  title: {
    color: theme.colors.ink,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: "800",
    letterSpacing: -0.3,
    textAlign: "center"
  },
  subtitle: {
    color: theme.colors.inkMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 22
  },
  summaryCard: {
    width: "100%",
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 18,
    marginBottom: 14,
    ...theme.shadows.sm
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10
  },
  summaryLabel: { color: theme.colors.inkMuted, fontSize: 13, fontWeight: "500" },
  summaryValue: {
    color: theme.colors.ink,
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 1,
    textAlign: "right",
    fontVariant: ["tabular-nums"]
  },
  totalAccent: {
    color: theme.colors.primary,
    fontSize: 17
  },
  divider: { height: 1, backgroundColor: theme.colors.borderLight, marginVertical: 12 },
  orderIdLabel: { color: theme.colors.inkMuted, fontSize: 11.5, marginBottom: 4 },
  orderIds: { color: theme.colors.ink, fontSize: 12.5, fontWeight: "700" },
  timelineCard: {
    width: "100%",
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    borderRadius: 20,
    padding: 16,
    marginBottom: 24
  },
  timelineRow: { flexDirection: "row", alignItems: "center", marginVertical: 6 },
  timelineText: { marginLeft: 12, flex: 1 },
  timelineTitle: { color: theme.colors.ink, fontSize: 13.5, fontWeight: "700" },
  timelineSub: { color: theme.colors.inkMuted, fontSize: 11.5, marginTop: 2 },
  primaryButton: {
    width: "100%",
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    ...theme.shadows.sm
  },
  primaryButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  secondaryButton: { paddingVertical: 16, minHeight: 48, justifyContent: "center" },
  secondaryButtonText: { color: theme.colors.primary, fontSize: 14, fontWeight: "700" }
});
