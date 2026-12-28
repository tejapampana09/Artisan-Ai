import { useI18n } from "../src/i18n";
import { View, Text, StyleSheet, Pressable, ScrollView, StatusBar } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useEffect } from "react";
import { clearReceipt, currentReceipt } from "../src/checkoutReceipt";
import { router, Redirect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "../src/theme";

export default function OrderConfirmation() {
  const { language } = useI18n();
  const tr = (en: string, te: string) => language === "te" ? te : en;
  const receipt = currentReceipt();
  useEffect(() => () => {
    if (receipt && currentReceipt() === receipt) clearReceipt();
  }, [receipt]);
  if (!receipt) return <Redirect href="/buyer-orders" />;
  const { orderIds, total } = receipt;
  const count = orderIds.length;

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
        <Text style={styles.eyebrow}>{tr("ORDER CONFIRMED", "ఆర్డర్ ఖరారైంది")}</Text>
        <Text style={styles.title}>{tr("Thank you for your order", "మీ ఆర్డర్‌కు ధన్యవాదాలు")}</Text>
        <Text style={styles.subtitle}>
          {tr("Track dispatch and delivery in My Orders.", "డెలివరీ వివరాలు నా ఆర్డర్లలో చూడండి.")}
        </Text>

        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{tr("Orders placed", "ఆర్డర్లు")}</Text>
            <Text style={styles.summaryValue}>{count}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{tr("Due on delivery", "చెల్లించాల్సిన మొత్తం")}</Text>
            <Text style={[styles.summaryValue, styles.totalAccent]}>
              ₹{total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
            </Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>{tr("Payment", "చెల్లింపు")}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1 }}>
              <Ionicons
                name="cash-outline"
                size={15}
                color={theme.colors.primary}
                style={{ marginRight: 5 }}
              />
              <Text style={[styles.summaryValue, { fontSize: 13 }]} numberOfLines={1}>
                Cash on Delivery (COD)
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
              <Text style={styles.timelineTitle}>{tr("Order confirmed", "ఆర్డర్ ఖరారైంది")}</Text>
              <Text style={styles.timelineSub}>{tr("Your order is safely recorded", "ఆర్డర్ నమోదు అయింది")}</Text>
            </View>
          </View>
          <View style={styles.timelineRow}>
            <Ionicons name="time-outline" size={22} color={theme.colors.primary} />
            <View style={styles.timelineText}>
              <Text style={styles.timelineTitle}>{tr("Artisan dispatch next", "వస్తువు త్వరలో పంపిస్తారు")}</Text>
              <Text style={styles.timelineSub}>{tr("Track updates from My Orders", "నా ఆర్డర్లలో వివరాలు చూడండి")}</Text>
            </View>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] }]}
          onPress={() => router.replace("/buyer-orders")}
        >
          <Ionicons name="receipt-outline" size={19} color="#FFFFFF" />
          <Text style={styles.primaryButtonText}>{tr("View My Orders", "నా ఆర్డర్లు")}</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.secondaryButton, pressed && { opacity: 0.7 }]}
          onPress={() => router.replace("/buyer")}
        >
          <Text style={styles.secondaryButtonText}>{tr("Continue Shopping", "షాపింగ్ కొనసాగించండి")}</Text>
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
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20
  },
  successCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: theme.colors.primary,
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
  title: { ...theme.typography.display, fontSize: 27, color: theme.colors.forest, textAlign: "center" },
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
