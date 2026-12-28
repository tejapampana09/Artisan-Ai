import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Modal
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../src/api";
import { getSession, clearSession } from "../src/storage";
import { theme } from "../src/theme";
import {
  Screen,
  BottomNavigation,
  EmptyState,
  ErrorState,
  SkeletonBox,
  StatusBadge,
  LanguageSelectorModal
} from "../src/components";
import { useI18n } from "../src/i18n";
import { subscribeNotifications } from "../src/notifications";
import { useRoleGuard } from "../src/authGuard";

export default function SellerDashboard() {
  useRoleGuard("seller");
  const { language, t } = useI18n();
  const [more, setMore] = useState(false);
  const [earnings, setEarnings] = useState(false);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof api.studioSummary>> | null>(null);
  const tr = (en:string, te:string) => language === "te" ? te : en;
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [readiness, setReadiness] = useState<any>(null);
  const [opportunities, setOpportunities] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [signOutModalVisible, setSignOutModalVisible] = useState(false);

  useEffect(() => {
    const unsub = subscribeNotifications((_, count) => setUnreadNotifs(count));
    return () => unsub();
  }, []);

  const loadData = async () => {
    setErrorMessage("");
    try {
      const sess = await getSession("STUDIO");
      if (!sess.token) {
        router.replace({ pathname: "/login", params: { role: "seller" } });
        return;
      }

      const [dash, read, opps, ords, totals] = await Promise.all([
        api.sellerDashboard().catch(() => null),
        api.sellerReadiness().catch(() => null),
        api.sellerOpportunities().catch(() => null),
        api.orders("seller").catch(() => []),
        api.studioSummary().catch(() => null)
      ]);

      setUser(sess.user);
      setDashboard(dash);
      setSummary(totals);
      setReadiness(read);
      setOpportunities(opps);
      setOrders(ords || []);
    } catch (err: any) {
      setErrorMessage(err?.detail || err?.message || "Failed to load dashboard data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const artisanName = user?.name || user?.full_name || (language === "te" ? "మాస్టర్ శిల్పి" : "Master Artisan");
  const craftSpecialty = user?.craft || user?.craft_specialization || "Handcrafted Heritage";
  const artisanInitials = artisanName
    .split(" ")
    .filter(Boolean)
    .map((w: string) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const totalRevenue = dashboard?.total_revenue ?? 0;
  const unitsSold = dashboard?.units_sold ?? 0;
  const totalViews = dashboard?.total_views ?? 0;
  const totalEnquiries = dashboard?.total_enquiries ?? 0;
  const deliveryStatus = dashboard?.delivery_status || {
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0
  };
  const productPerformance = dashboard?.product_performance || [];

  const doSignOut = async () => {
    setSignOutModalVisible(false);
    await clearSession("STUDIO");
    await clearSession();
    router.replace("/buyer");
  };

  const pendingOrders = orders.filter((o) => {
    const s = (o.status || "").toUpperCase();
    return s === "CONFIRMED" || s === "PROCESSING" || s === "PENDING";
  });

  const hasValidAvatar = Boolean(user?.avatar_url && !String(user.avatar_url).includes(".svg"));

  return (
    <View style={styles.root}>
      <Screen
        scrollable
        refreshing={refreshing}
        onRefresh={onRefresh}
        withBottomNavPadding
        contentContainerStyle={styles.container}
      >
        <LanguageSelectorModal
          visible={langModalVisible}
          onClose={() => setLangModalVisible(false)}
        />

        {/* Clean Artisan Studio Header */}
        <View style={styles.cleanHeader}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => router.push("/seller-profile" as any)}
              style={({ pressed }) => [styles.avatarWrap, pressed && { opacity: 0.8 }]}
              hitSlop={8}
            >
              {hasValidAvatar ? (
                <Image
                  source={{ uri: user.avatar_url }}
                  style={styles.headerAvatar}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.headerAvatarFallback}>
                  <Text style={styles.headerAvatarInitials}>{artisanInitials || "A"}</Text>
                </View>
              )}
              <View style={styles.onlineDot} />
            </Pressable>
            <View style={styles.headerTitleBox}>
              <View style={styles.headerNameRow}>
                <Text style={styles.headerGreeting}>
                  {language === "te" ? "నమస్కారం," : "Studio of"}
                </Text>
                <Text style={styles.headerName} numberOfLines={1}>{artisanName}</Text>
              </View>
              <View style={styles.headerSubRow}>
                <Ionicons name="leaf-outline" size={12} color={theme.colors.primary} />
                <Text style={styles.headerSub} numberOfLines={1}>
                  {craftSpecialty}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.headerRightActions}>
            <Pressable
              style={({ pressed }) => [styles.headerLangPill, pressed && { opacity: 0.75 }]}
              onPress={() => setLangModalVisible(true)}
              hitSlop={6}
            >
              <Ionicons name="globe-outline" size={14} color={theme.colors.primary} />
              <Text style={styles.headerLangText}>
                {language === "te" ? "తెలుగు" : language === "hi" ? "हिन्दी" : "EN"}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.headerIconBtn, pressed && { opacity: 0.75 }]}
              onPress={() => router.push("/notifications")}
              hitSlop={6}
            >
              <Ionicons name="notifications-outline" size={19} color={theme.colors.ink} />
              {unreadNotifs > 0 && (
                <View style={styles.cleanNotifBadge}>
                  <Text style={styles.cleanNotifBadgeText}>
                    {unreadNotifs > 99 ? "99+" : unreadNotifs}
                  </Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <SkeletonBox height={128} borderRadius={24} style={{ marginBottom: 16 }} />
            <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
              <SkeletonBox height={108} style={{ flex: 1 }} borderRadius={20} />
              <SkeletonBox height={108} style={{ flex: 1 }} borderRadius={20} />
            </View>
            <SkeletonBox height={108} borderRadius={20} style={{ marginBottom: 16 }} />
          </View>
        ) : errorMessage ? (
          <ErrorState message={errorMessage} onRetry={loadData} />
        ) : (
          <>
            <Pressable
              style={({ pressed }) => [styles.chatCard, pressed && { opacity: 0.94, transform: [{ scale: 0.99 }] }]}
              onPress={() => router.push({ pathname: "/seller-ai", params: { talk: "1" } })}
            >
              <View style={styles.chatTopRow}>
                <View style={styles.chatIconCircle}>
                  <Ionicons name="mic-outline" size={26} color="#FFFFFF" />
                </View>
                <View style={styles.chatLivePill}>
                  <View style={styles.chatLiveDot} />
                  <Text style={styles.chatLiveText}>{tr("GEMINI LIVE", "జెమిని లైవ్")}</Text>
                </View>
              </View>
              <Text style={styles.chatTitle}>{tr("Ask AI", "AI ని అడగండి")}</Text>
              <Text style={styles.chatSubtitle}>
                {tr(
                  "Talk about your craft, prices or orders.",
                  "మీ వస్తువు, ధర, ఆర్డర్ల గురించి మాట్లాడండి."
                )}
              </Text>
              <View style={styles.chatCtaRow}>
                <Text style={styles.chatCtaText}>
                  {tr("Start Voice Studio", "వాయిస్ స్టూడియో ప్రారంభించండి")}
                </Text>
                <Ionicons name="arrow-forward" size={15} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={styles.shortcuts}>
              {([
                ["camera-outline", tr("Sell product", "వస్తువు అమ్మండి"), tr("Photo & AI", "ఫోటో & AI"), () => router.push("/seller-ai")],
                ["bag-handle-outline", tr("My orders", "నా ఆర్డర్లు"), `${pendingOrders.length} ${tr("open", "పెండింగ్")}`, () => router.push("/seller-orders")],
                ["cube-outline", tr("My products", "నా వస్తువులు"), `${productPerformance.length || 0} ${tr("items", "వస్తువులు")}`, () => router.push("/seller-products")],
                ["wallet-outline", tr("My earnings", "నా ఆదాయం"), `₹${Number(summary?.sales ?? totalRevenue).toLocaleString("en-IN")}`, () => setEarnings((v) => !v)]
              ] as const).map(([icon, label, meta, action]) => (
                <Pressable
                  key={label}
                  style={({ pressed }) => [styles.shortcut, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
                  onPress={action}
                >
                  <View style={styles.shortcutIconBox}>
                    <Ionicons name={icon} size={22} color={theme.colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.shortLabel}>{label}</Text>
                    <Text style={styles.shortMeta} numberOfLines={1}>{meta}</Text>
                  </View>
                </Pressable>
              ))}
            </View>

            {earnings && (
              <View style={styles.earnings}>
                {!summary ? (
                  <Text style={styles.earningsNote}>
                    {tr("Pull to refresh sales.", "అమ్మకాల కోసం రిఫ్రెష్ చేయండి.")}
                  </Text>
                ) : (
                  <>
                    <View style={styles.earningsHeaderRow}>
                      <Text style={styles.earningsHeading}>
                        {tr("Earnings Summary", "ఆదాయ వివరాలు")}
                      </Text>
                      <Ionicons name="shield-checkmark-outline" size={16} color={theme.colors.success} />
                    </View>
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>{tr("Delivered sales", "డెలివరీ అయిన అమ్మకాలు")}</Text>
                      <Text style={styles.earningsValPrimary}>₹{Number(summary.sales).toLocaleString("en-IN")}</Text>
                    </View>
                    <View style={styles.earningsDivider} />
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>{tr("Open orders", "పూర్తి కావాల్సినవి")}</Text>
                      <Text style={styles.earningsVal}>{summary.open_orders}</Text>
                    </View>
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>{tr("Delivered", "డెలివరీ అయినవి")}</Text>
                      <Text style={styles.earningsVal}>{summary.delivered}</Text>
                    </View>
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>{tr("Estimated profit", "అంచనా లాభం")}</Text>
                      <Text style={[styles.earningsVal, { color: theme.colors.success }]}>
                        {summary.estimated_profit == null
                          ? tr("Missing costs", "ఖర్చులు తెలియవు")
                          : "₹" + Number(summary.estimated_profit).toLocaleString("en-IN")}
                      </Text>
                    </View>
                    <Text style={styles.earningsNote}>
                      {tr(
                        "Uses current costs, before fees. Refunds excluded.",
                        "ప్రస్తుత ఖర్చులతో, ఫీజులకు ముందు. రిఫండ్లు మినహాయించాం."
                      )}
                    </Text>
                  </>
                )}
              </View>
            )}

            <View style={styles.moreRow}>
              <Pressable
                style={({ pressed }) => [styles.moreBtn, pressed && { opacity: 0.75 }]}
                onPress={() => setMore((v) => !v)}
              >
                <Text style={styles.moreBtnText}>
                  {more ? tr("Hide tools", "దాచు") : tr("More studio tools", "ఇతర సదుపాయాలు")}
                </Text>
                <Ionicons
                  name={more ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={theme.colors.primary}
                />
              </Pressable>
              <Pressable
                accessibilityLabel="Sign out"
                style={({ pressed }) => [styles.signOutIconBtn, pressed && { opacity: 0.7 }]}
                hitSlop={10}
                onPress={() => setSignOutModalVisible(true)}
              >
                <Ionicons name="log-out-outline" size={20} color={theme.colors.primary} />
              </Pressable>
            </View>

            {more && (
              <>
                {/* Studio Revenue & Growth Card */}
                <View style={styles.revenueCard}>
                  <View style={styles.revenueTopRow}>
                    <View>
                      <Text style={styles.revenueLabel}>
                        {language === "te" ? "మొత్తం ఆదాయం" : "STUDIO REVENUE"}
                      </Text>
                      <Text style={styles.revenueValue}>₹{totalRevenue.toLocaleString("en-IN")}</Text>
                    </View>
                    <View style={styles.revenueBadge}>
                      <Ionicons name="sparkles" size={13} color={theme.colors.success} />
                      <Text style={styles.revenueBadgeText}>
                        {unitsSold} {language === "te" ? "అమ్మకాలు" : "Crafts Sold"}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.metricsStrip}>
                    <Pressable
                      style={styles.metricPill}
                      onPress={() => router.push("/seller-orders")}
                    >
                      <Text style={styles.metricPillNumber}>{pendingOrders.length}</Text>
                      <Text style={styles.metricPillLabel}>
                        {language === "te" ? "పెండింగ్ ఆర్డర్లు" : "Pending"}
                      </Text>
                    </Pressable>

                    <View style={styles.metricPillDivider} />

                    <Pressable
                      style={styles.metricPill}
                      onPress={() => router.push("/seller-enquiries")}
                    >
                      <Text style={styles.metricPillNumber}>{totalEnquiries}</Text>
                      <Text style={styles.metricPillLabel}>
                        {language === "te" ? "ఎంక్వైరీలు" : "Inquiries"}
                      </Text>
                    </Pressable>

                    <View style={styles.metricPillDivider} />

                    <View style={styles.metricPill}>
                      <Text style={styles.metricPillNumber}>{totalViews}</Text>
                      <Text style={styles.metricPillLabel}>
                        {language === "te" ? "క్రాఫ్ట్ వ్యూస్" : "Craft Views"}
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Quick Studio Actions */}
                <View style={styles.actionGrid}>
                  <Pressable
                    style={({ pressed }) => [styles.actionCardPrimary, pressed && { opacity: 0.9 }]}
                    onPress={() => router.push("/seller-ai")}
                  >
                    <View style={styles.actionCardIconBox}>
                      <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionPrimaryTitle}>
                        {language === "te" ? "AI క్రాఫ్ట్ స్టూడియో" : "AI Craft Studio"}
                      </Text>
                      <Text style={styles.actionPrimarySub}>
                        {language === "te" ? "ఫోటో & వాయిస్ లిస్టింగ్" : "Photo & voice listing"}
                      </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [styles.actionCardSecondary, pressed && { opacity: 0.85 }]}
                    onPress={() => router.push("/seller-products")}
                  >
                    <View style={styles.actionCardSecondaryIconBox}>
                      <Ionicons name="cube-outline" size={18} color={theme.colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionSecondaryTitle}>
                        {language === "te" ? "నా కళాఖండాలు" : "My Creations"}
                      </Text>
                      <Text style={styles.actionSecondarySub}>
                        {language === "te" ? "వస్తువులు & ధరలు" : "Catalog & pricing"}
                      </Text>
                    </View>
                  </Pressable>
                </View>

                {/* Order Fulfillment Pipeline */}
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    {language === "te" ? "ఆర్డర్ డెలివరీ స్థితి" : "Fulfillment Pipeline"}
                  </Text>
                  <Pressable onPress={() => router.push("/seller-orders")} hitSlop={8}>
                    <Text style={styles.sectionLink}>
                      {language === "te" ? "అన్నీ చూడండి →" : "View All →"}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.pipelineCard}>
                  <View style={styles.stageItem}>
                    <View style={[styles.stageBadge, { backgroundColor: theme.colors.primaryLight }]}>
                      <Text style={[styles.stageCount, { color: theme.colors.primary }]}>
                        {deliveryStatus.confirmed ?? 0}
                      </Text>
                    </View>
                    <Text style={styles.stageName} numberOfLines={1}>
                      {language === "te" ? "ధృవీకరణ" : "Confirmed"}
                    </Text>
                  </View>

                  <View style={styles.stageItem}>
                    <View style={[styles.stageBadge, { backgroundColor: theme.colors.warningLight }]}>
                      <Text style={[styles.stageCount, { color: theme.colors.warning }]}>
                        {deliveryStatus.processing ?? 0}
                      </Text>
                    </View>
                    <Text style={styles.stageName} numberOfLines={1}>
                      {language === "te" ? "ప్యాకింగ్" : "Packed"}
                    </Text>
                  </View>

                  <View style={styles.stageItem}>
                    <View style={[styles.stageBadge, { backgroundColor: "#EEF2FF" }]}>
                      <Text style={[styles.stageCount, { color: "#3730A3" }]}>
                        {deliveryStatus.shipped ?? 0}
                      </Text>
                    </View>
                    <Text style={styles.stageName} numberOfLines={1}>
                      {language === "te" ? "రవాణా" : "Dispatched"}
                    </Text>
                  </View>

                  <View style={styles.stageItem}>
                    <View style={[styles.stageBadge, { backgroundColor: theme.colors.successLight }]}>
                      <Text style={[styles.stageCount, { color: theme.colors.success }]}>
                        {deliveryStatus.delivered ?? 0}
                      </Text>
                    </View>
                    <Text style={styles.stageName} numberOfLines={1}>
                      {language === "te" ? "చేరింది" : "Delivered"}
                    </Text>
                  </View>
                </View>

                {/* Craft Performance */}
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    {language === "te" ? "కళాఖండాల పనితీరు" : "Craft Performance"}
                  </Text>
                  <Pressable onPress={() => router.push("/seller-products")} hitSlop={8}>
                    <Text style={styles.sectionLink}>
                      {language === "te" ? "అన్నీ చూడండి" : "All Crafts"}
                    </Text>
                  </Pressable>
                </View>

                {productPerformance.length === 0 ? (
                  <View style={styles.emptyCraftBox}>
                    <Ionicons name="sparkles-outline" size={24} color={theme.colors.primary} style={{ marginBottom: 6 }} />
                    <Text style={styles.emptyCraftText}>
                      {language === "te"
                        ? "ఇంకా హస్తకళల పనితీరు సమాచారం లేదు. AI తో కొత్త హస్తకళను సృష్టించండి."
                        : "No crafts listed yet. Create your first piece with AI to track views and earnings."}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.perfList}>
                    {productPerformance.slice(0, 4).map((prod: any) => (
                      <Pressable
                        key={prod.product_id}
                        style={({ pressed }) => [styles.perfCard, pressed && { opacity: 0.85 }]}
                        onPress={() => router.push("/seller-products")}
                      >
                        <Image
                          source={{
                            uri:
                              prod.image_url ||
                              "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=400"
                          }}
                          style={styles.perfThumb}
                          resizeMode="cover"
                        />
                        <View style={styles.perfBody}>
                          <View style={styles.perfTitleRow}>
                            <Text style={styles.perfTitle} numberOfLines={1}>
                              {prod.title}
                            </Text>
                            <Text style={styles.perfPrice}>
                              ₹{Number(prod.price || 0).toLocaleString("en-IN")}
                            </Text>
                          </View>

                          <View style={styles.perfMetaRow}>
                            <View style={styles.perfMetricChip}>
                              <Ionicons name="eye-outline" size={12} color={theme.colors.inkMuted} />
                              <Text style={styles.perfMetricText}>{prod.views ?? 0} views</Text>
                            </View>
                            <View style={styles.perfMetricChip}>
                              <Ionicons name="cube-outline" size={12} color={theme.colors.inkMuted} />
                              <Text style={styles.perfMetricText}>{prod.units_sold ?? 0} sold</Text>
                            </View>
                            <View style={styles.perfStockChip}>
                              <Text style={styles.perfStockText}>
                                {prod.stock} {language === "te" ? "స్టాక్" : "in stock"}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}

                {/* Recent Orders */}
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>
                    {language === "te" ? "ఇటీవలి ఆర్డర్లు" : "Recent Orders"}
                  </Text>
                  <Pressable onPress={() => router.push("/seller-orders")} hitSlop={8}>
                    <Text style={styles.sectionLink}>
                      {language === "te" ? "ఆర్డర్ల జాబితా →" : "Order List →"}
                    </Text>
                  </Pressable>
                </View>

                {orders.length === 0 ? (
                  <EmptyState
                    icon="receipt-outline"
                    title={t("noOrdersYet")}
                    description={t("noOrdersDesc")}
                    actionLabel={t("addNewCraft")}
                    onAction={() => router.push("/seller-ai")}
                  />
                ) : (
                  <View style={styles.ordersList}>
                    {orders.slice(0, 3).map((ord) => (
                      <Pressable
                        key={ord.id}
                        style={({ pressed }) => [styles.orderCard, pressed && { opacity: 0.85 }]}
                        onPress={() => router.push("/seller-orders")}
                      >
                        <View style={styles.orderTop}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={styles.orderId}>Order #{ord.id}</Text>
                            <Text style={styles.orderTitle} numberOfLines={1}>
                              {ord.product_title || `Handcrafted Item #${ord.product_id}`}
                            </Text>
                          </View>
                          <StatusBadge status={ord.status || "CONFIRMED"} type="order" />
                        </View>

                        <View style={styles.orderBottom}>
                          <View style={styles.orderBuyerRow}>
                            <Ionicons name="person-outline" size={12} color={theme.colors.inkMuted} />
                            <Text style={styles.orderBuyer} numberOfLines={1}>
                              {ord.buyer_name || "Verified Patron"} (×{ord.quantity || 1})
                            </Text>
                          </View>
                          <Text style={styles.orderPrice}>
                            ₹{Number(ord.total_price || 0).toLocaleString("en-IN")}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}
              </>
            )}
          </>
        )}
      </Screen>

      {/* Pinned Floating Bottom Navigation */}
      <BottomNavigation role="seller" />

      {/* Sign-Out Confirmation Modal */}
      <Modal
        visible={signOutModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSignOutModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setSignOutModalVisible(false)}
        >
          <Pressable style={styles.signOutModal} onPress={() => {}}>
            <View style={styles.signOutIconCircle}>
              <Ionicons name="log-out-outline" size={28} color={theme.colors.danger} />
            </View>
            <Text style={styles.signOutModalTitle}>Sign out of Studio?</Text>
            <Text style={styles.signOutModalBody}>
              You'll be taken back to the Buyer Marketplace. Your studio catalog and orders stay completely safe.
            </Text>
            <View style={styles.signOutModalActions}>
              <Pressable
                style={({ pressed }) => [styles.signOutCancelBtn, pressed && { opacity: 0.8 }]}
                onPress={() => setSignOutModalVisible(false)}
              >
                <Text style={styles.signOutCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.signOutConfirmBtn, pressed && { opacity: 0.9 }]}
                onPress={doSignOut}
              >
                <Ionicons name="log-out-outline" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.signOutConfirmText}>Yes, Sign Out</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.background
  },
  chatCard: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.xxl,
    padding: 22,
    gap: 8,
    marginBottom: 16,
    ...theme.shadows.md
  },
  chatTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4
  },
  chatIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255, 255, 255, 0.18)",
    alignItems: "center",
    justifyContent: "center"
  },
  chatLivePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.16)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.full
  },
  chatLiveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.colors.accent
  },
  chatLiveText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.8
  },
  chatTitle: {
    fontWeight: "800",
    fontSize: 25,
    letterSpacing: -0.4,
    color: "#FFFFFF"
  },
  chatSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: "rgba(255, 246, 238, 0.92)"
  },
  chatCtaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6
  },
  chatCtaText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF"
  },
  shortcuts: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12
  },
  shortcut: {
    width: "48%",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 16,
    gap: 12,
    minHeight: 112,
    justifyContent: "space-between",
    ...theme.shadows.sm
  },
  shortcutIconBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center"
  },
  shortLabel: {
    fontWeight: "700",
    fontSize: 15,
    color: theme.colors.ink
  },
  shortMeta: {
    fontSize: 11.5,
    fontWeight: "600",
    color: theme.colors.inkMuted,
    marginTop: 2
  },
  earnings: {
    backgroundColor: theme.colors.surface,
    marginTop: 14,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 18,
    gap: 9,
    ...theme.shadows.sm
  },
  earningsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2
  },
  earningsHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink
  },
  earningsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  earningsKey: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.inkMuted,
    flex: 1
  },
  earningsValPrimary: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"]
  },
  earningsVal: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"]
  },
  earningsDivider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 2
  },
  earningsNote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.inkMuted,
    marginTop: 4
  },
  moreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    marginBottom: 4
  },
  moreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 48,
    paddingVertical: 12,
    paddingRight: 12
  },
  moreBtnText: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.primary
  },
  signOutIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center"
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24
  },
  cleanHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    marginBottom: 14
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 10
  },
  avatarWrap: {
    position: "relative"
  },
  headerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.cream,
    borderWidth: 1.5,
    borderColor: theme.colors.border
  },
  headerAvatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1.5,
    borderColor: theme.colors.primaryMuted,
    alignItems: "center",
    justifyContent: "center"
  },
  headerAvatarInitials: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.primary
  },
  onlineDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: theme.colors.success,
    borderWidth: 2,
    borderColor: theme.colors.background
  },
  headerTitleBox: {
    marginLeft: 10,
    flex: 1
  },
  headerNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4
  },
  headerGreeting: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    fontWeight: "500"
  },
  headerName: {
    fontSize: 15.5,
    fontWeight: "800",
    color: theme.colors.ink,
    flexShrink: 1
  },
  headerSubRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2
  },
  headerSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    fontWeight: "500",
    flexShrink: 1
  },
  headerRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  headerLangPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 11,
    minHeight: 38,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs
  },
  headerLangText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: theme.colors.primary
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs
  },
  cleanNotifBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    backgroundColor: theme.colors.danger,
    borderRadius: 9,
    minWidth: 17,
    height: 17,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: theme.colors.background
  },
  cleanNotifBadgeText: {
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "800"
  },
  loadingContainer: {
    marginTop: 8
  },
  revenueCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    marginBottom: 14,
    ...theme.shadows.sm
  },
  revenueTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
    gap: 8
  },
  revenueLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: theme.colors.inkMuted,
    marginBottom: 2
  },
  revenueValue: {
    fontSize: 26,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"]
  },
  revenueBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.successLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
    gap: 4
  },
  revenueBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.success
  },
  metricsStrip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.cream,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6
  },
  metricPill: {
    flex: 1,
    alignItems: "center"
  },
  metricPillNumber: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"]
  },
  metricPillLabel: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    fontWeight: "600",
    marginTop: 2
  },
  metricPillDivider: {
    width: 1,
    height: 24,
    backgroundColor: theme.colors.border
  },
  actionGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16
  },
  actionCardPrimary: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    borderRadius: 18,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...theme.shadows.sm
  },
  actionCardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    alignItems: "center",
    justifyContent: "center"
  },
  actionPrimaryTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF"
  },
  actionPrimarySub: {
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.88)",
    marginTop: 1
  },
  actionCardSecondary: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...theme.shadows.sm
  },
  actionCardSecondaryIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center"
  },
  actionSecondaryTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: theme.colors.ink
  },
  actionSecondarySub: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    marginTop: 1
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    marginTop: 4
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink
  },
  sectionLink: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.primary
  },
  pipelineCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
    ...theme.shadows.sm
  },
  stageItem: {
    flex: 1,
    alignItems: "center"
  },
  stageBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 5
  },
  stageCount: {
    fontSize: 15,
    fontWeight: "800"
  },
  stageName: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted
  },
  emptyCraftBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    marginBottom: 16,
    ...theme.shadows.xs
  },
  emptyCraftText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 18
  },
  perfList: {
    gap: 10,
    marginBottom: 16
  },
  perfCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 11,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...theme.shadows.sm
  },
  perfThumb: {
    width: 54,
    height: 54,
    borderRadius: 12,
    backgroundColor: theme.colors.cream
  },
  perfBody: {
    flex: 1
  },
  perfTitleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5
  },
  perfTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
    flex: 1,
    marginRight: 6
  },
  perfPrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"]
  },
  perfMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8
  },
  perfMetricChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3
  },
  perfMetricText: {
    fontSize: 11,
    color: theme.colors.inkMuted
  },
  perfStockChip: {
    backgroundColor: theme.colors.cream,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: theme.radius.full,
    marginLeft: "auto"
  },
  perfStockText: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.inkMuted
  },
  ordersList: {
    gap: 10,
    marginBottom: 16
  },
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm
  },
  orderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8
  },
  orderId: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted
  },
  orderTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
    marginTop: 2
  },
  orderBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight,
    paddingTop: 8
  },
  orderBuyerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flex: 1
  },
  orderBuyer: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    flexShrink: 1
  },
  orderPrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"]
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.45)",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 32
  },
  signOutModal: {
    width: "92%",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    padding: 24,
    alignItems: "center",
    ...theme.shadows.lg
  },
  signOutIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.dangerLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14
  },
  signOutModalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 6,
    textAlign: "center"
  },
  signOutModalBody: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 8
  },
  signOutModalActions: {
    flexDirection: "row",
    gap: 10,
    width: "100%"
  },
  signOutCancelBtn: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center"
  },
  signOutCancelText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink
  },
  signOutConfirmBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.danger,
    alignItems: "center",
    justifyContent: "center"
  },
  signOutConfirmText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF"
  }
});
