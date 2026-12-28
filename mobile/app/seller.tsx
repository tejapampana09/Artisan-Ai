import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ImageBackground,
  Modal,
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
  ArtisanLogoLoader,
  StatusBadge,
  LanguageSelectorModal,
} from "../src/components";
import { useI18n } from "../src/i18n";
import { subscribeNotifications } from "../src/notifications";
import { useRoleGuard } from "../src/authGuard";

const SELLER_HERO_MOTIF = require("../assets/seller-hero-motif.jpg");

export default function SellerDashboard() {
  useRoleGuard("seller");
  const { language, t } = useI18n();
  const [more, setMore] = useState(false);
  const [earnings, setEarnings] = useState(false);
  const [summary, setSummary] = useState<Awaited<
    ReturnType<typeof api.studioSummary>
  > | null>(null);
  const tr = (en: string, te: string) => (language === "te" ? te : en);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [dashboard, setDashboard] = useState<any>(null);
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

      const [dash, ords, totals] = await Promise.all([
        api.sellerDashboard().catch(() => null),
        api.orders("seller").catch(() => []),
        api.studioSummary().catch(() => null),
      ]);

      setUser(sess.user);
      setDashboard(dash);
      setSummary(totals);
      setOrders(ords || []);
    } catch (err: any) {
      setErrorMessage(
        err?.detail || err?.message || "Failed to load dashboard data."
      );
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

  const artisanName =
    user?.name ||
    user?.full_name ||
    (language === "te" ? "మాస్టర్ శిల్పి" : "Artisan");
  const firstName = String(artisanName).split(" ")[0];
  const locationOrCraft =
    user?.city ||
    user?.district ||
    user?.craft ||
    user?.craft_specialization ||
    "Handcrafted Heritage";

  const totalRevenue = Number(summary?.sales ?? dashboard?.total_revenue ?? 0);
  const unitsSold = dashboard?.units_sold ?? 0;
  const totalViews = dashboard?.total_views ?? 0;
  const totalEnquiries = dashboard?.total_enquiries ?? 0;
  const deliveryStatus = dashboard?.delivery_status || {
    confirmed: 0,
    processing: 0,
    shipped: 0,
    delivered: 0,
    cancelled: 0,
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

  const openOrderCount = summary?.open_orders ?? pendingOrders.length;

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

        {/* Editorial Studio Header */}
        <View style={styles.topHeader}>
          <Pressable
            style={styles.headerLeft}
            onPress={() => router.push("/seller-profile" as any)}
          >
            <View style={styles.titleRow}>
              <Text style={styles.studioTitle}>Artisan Studio</Text>
              <View style={styles.studioPill}>
                <Text style={styles.studioPillText}>STUDIO</Text>
              </View>
            </View>
            <Text style={styles.greetingSub} numberOfLines={1}>
              {tr(`Namaste, ${firstName}`, `నమస్కారం, ${firstName}`)} • {locationOrCraft}
            </Text>
          </Pressable>

          <View style={styles.headerRight}>
            <Pressable
              style={({ pressed }) => [styles.langPill, pressed && { opacity: 0.78 }]}
              onPress={() => setLangModalVisible(true)}
              hitSlop={6}
            >
              <Ionicons name="globe-outline" size={14} color={theme.colors.ink} />
              <Text style={styles.langPillText}>
                {language === "te"
                  ? "తెలుగు"
                  : language === "hi"
                  ? "हिन्दी"
                  : language === "ta"
                  ? "தமிழ்"
                  : language === "bn"
                  ? "বাংলা"
                  : "EN / తె"}
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.bellBtn, pressed && { opacity: 0.78 }]}
              onPress={() => router.push("/notifications")}
              hitSlop={6}
              accessibilityLabel="Notifications"
            >
              <Ionicons
                name="notifications-outline"
                size={20}
                color={theme.colors.ink}
              />
              {unreadNotifs > 0 && <View style={styles.bellAmberDot} />}
            </Pressable>
          </View>
        </View>

        {loading && !refreshing ? (
          <View style={styles.loaderWrap}>
            <ArtisanLogoLoader size={66} />
          </View>
        ) : errorMessage ? (
          <ErrorState message={errorMessage} onRetry={loadData} />
        ) : (
          <>
            {/* Bespoke Terracotta Craft-Motif Gemini Live Hero Card */}
            <Pressable
              style={({ pressed }) => [
                styles.heroOuter,
                pressed && { opacity: 0.94, transform: [{ scale: 0.99 }] },
              ]}
              onPress={() =>
                router.push({ pathname: "/seller-ai", params: { talk: "1" } })
              }
            >
              <ImageBackground
                source={SELLER_HERO_MOTIF}
                style={styles.heroCard}
                imageStyle={styles.heroCardRadius}
                resizeMode="cover"
              >
                <View style={styles.heroTopRow}>
                  <View style={styles.heroMicBadge}>
                    <Ionicons name="mic-outline" size={22} color="#FFFFFF" />
                  </View>
                  <Text style={styles.heroHeadline} numberOfLines={2}>
                    {tr("Gemini Live · Talk to List", "జెమిని లైవ్ · మాట్లాడి లిస్ట్ చేయండి")}
                  </Text>
                </View>

                <Text style={styles.heroDesc}>
                  {tr(
                    "Add photo & speak to auto-fill details",
                    "ఫోటో పెట్టి మాట్లాడితే వివరాలు ఆటో-ఫిల్ అవుతాయి"
                  )}
                </Text>

                <View style={styles.heroBottomRow}>
                  <View style={styles.heroStartPill}>
                    <Ionicons
                      name="camera-outline"
                      size={15}
                      color={theme.colors.white}
                    />
                    <Text style={styles.heroStartText}>
                      {tr("Start Listing →", "లిస్టింగ్ ప్రారంభించండి →")}
                    </Text>
                  </View>

                  <View style={styles.heroArrowCircle}>
                    <Ionicons
                      name="arrow-forward"
                      size={18}
                      color={theme.colors.primary}
                    />
                  </View>
                </View>
              </ImageBackground>
            </Pressable>

            {/* 2x2 Clean Horizontal Action Tiles */}
            <View style={styles.quickGrid}>
              {(
                [
                  [
                    "camera-outline",
                    tr("Sell product", "వస్తువు అమ్మండి"),
                    () => router.push("/seller-ai"),
                  ],
                  [
                    "cube-outline",
                    tr("My orders", "నా ఆర్డర్లు"),
                    () => router.push("/seller-orders"),
                  ],
                  [
                    "grid-outline",
                    tr("My products", "నా వస్తువులు"),
                    () => router.push("/seller-products"),
                  ],
                  [
                    "wallet-outline",
                    tr("My earnings", "నా ఆదాయం"),
                    () => setEarnings((v) => !v),
                  ],
                ] as const
              ).map(([icon, label, action]) => (
                <Pressable
                  key={label}
                  style={({ pressed }) => [
                    styles.quickTile,
                    pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
                  ]}
                  onPress={action}
                >
                  <View style={styles.quickTileIcon}>
                    <Ionicons
                      name={icon}
                      size={20}
                      color={theme.colors.primary}
                    />
                  </View>
                  <Text style={styles.quickTileLabel} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Optional Expanded Earnings Breakdown */}
            {earnings && (
              <View style={styles.earningsCard}>
                {!summary ? (
                  <Text style={styles.earningsNote}>
                    {tr(
                      "Pull to refresh sales summary.",
                      "అమ్మకాల వివరాల కోసం రిఫ్రెష్ చేయండి."
                    )}
                  </Text>
                ) : (
                  <>
                    <View style={styles.earningsHeaderRow}>
                      <Text style={styles.earningsHeading}>
                        {tr("Earnings Summary", "ఆదాయ వివరాలు")}
                      </Text>
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={16}
                        color={theme.colors.success}
                      />
                    </View>
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>
                        {tr("Delivered sales", "డెలివరీ అయిన అమ్మకాలు")}
                      </Text>
                      <Text style={styles.earningsValPrimary}>
                        ₹{Number(summary.sales).toLocaleString("en-IN")}
                      </Text>
                    </View>
                    <View style={styles.earningsDivider} />
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>
                        {tr("Delivered orders", "డెలివరీ అయినవి")}
                      </Text>
                      <Text style={styles.earningsVal}>{summary.delivered}</Text>
                    </View>
                    <View style={styles.earningsRow}>
                      <Text style={styles.earningsKey}>
                        {tr("Estimated profit", "అంచనా లాభం")}
                      </Text>
                      <Text
                        style={[
                          styles.earningsVal,
                          { color: theme.colors.success },
                        ]}
                      >
                        {summary.estimated_profit == null
                          ? tr("Missing costs", "ఖర్చులు తెలియవు")
                          : "₹" +
                            Number(summary.estimated_profit).toLocaleString(
                              "en-IN"
                            )}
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

            {/* Always-Visible "Today at a glance" KPI Section */}
            <Text style={styles.sectionHeading}>
              {tr("Today at a glance", "ఈరోజు వివరాలు")}
            </Text>
            <View style={styles.kpiRow}>
              <Pressable
                style={({ pressed }) => [styles.kpiCard, pressed && { opacity: 0.9 }]}
                onPress={() => setEarnings((v) => !v)}
              >
                <Text style={styles.kpiValue} numberOfLines={1}>
                  ₹{totalRevenue.toLocaleString("en-IN")}
                </Text>
                <View style={styles.kpiFooter}>
                  <Text style={styles.kpiLabel}>{tr("Sales", "అమ్మకాలు")}</Text>
                  <View style={styles.kpiBadgeGreen}>
                    <Text style={styles.kpiBadgeGreenText}>
                      {unitsSold} {tr("sold", "అమ్మినవి")}
                    </Text>
                  </View>
                </View>
              </Pressable>

              <Pressable
                style={({ pressed }) => [styles.kpiCard, pressed && { opacity: 0.9 }]}
                onPress={() => router.push("/seller-orders")}
              >
                <Text style={styles.kpiValue}>{openOrderCount}</Text>
                <View style={styles.kpiFooter}>
                  <Text style={styles.kpiLabel}>
                    {tr("Open Orders", "ఆర్డర్లు")}
                  </Text>
                  <View
                    style={[
                      styles.kpiBadgeGreen,
                      openOrderCount === 0 && styles.kpiBadgeNeutral,
                    ]}
                  >
                    <Text
                      style={[
                        styles.kpiBadgeGreenText,
                        openOrderCount === 0 && styles.kpiBadgeNeutralText,
                      ]}
                    >
                      {openOrderCount > 0
                        ? `${openOrderCount} ${tr("active", "పెండింగ్")}`
                        : tr("All clear", "పూర్తి")}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>

            {/* Always-Visible Recent Creations Section */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionHeadingFlush}>
                {tr("Recent Creations", "ఇటీవలి కళాఖండాలు")}
              </Text>
              <Pressable
                onPress={() => router.push("/seller-products")}
                hitSlop={8}
              >
                <Text style={styles.sectionLink}>
                  {tr("See all", "అన్నీ చూడండి")}
                </Text>
              </Pressable>
            </View>

            {productPerformance.length === 0 ? (
              <Pressable
                style={styles.emptyCraftBox}
                onPress={() => router.push("/seller-ai")}
              >
                <View style={styles.emptyCraftIcon}>
                  <Ionicons
                    name="sparkles-outline"
                    size={22}
                    color={theme.colors.primary}
                  />
                </View>
                <Text style={styles.emptyCraftTitle}>
                  {tr("List your first craft", "మొదటి వస్తువుని లిస్ట్ చేయండి")}
                </Text>
                <Text style={styles.emptyCraftText}>
                  {tr(
                    "Take a photo and talk to Gemini Live to publish in seconds.",
                    "ఫోటో తీసి Gemini Live తో మాట్లాడి క్షణాల్లో పబ్లిష్ చేయండి."
                  )}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.creationsList}>
                {productPerformance.slice(0, 3).map((prod: any) => {
                  const isLive = Number(prod.stock ?? 1) > 0;
                  return (
                    <Pressable
                      key={prod.product_id}
                      style={({ pressed }) => [
                        styles.creationCard,
                        pressed && { opacity: 0.9 },
                      ]}
                      onPress={() => router.push("/seller-products")}
                    >
                      <Image
                        source={{
                          uri:
                            prod.enhanced_image_url ||
                            prod.image_url ||
                            "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=400",
                        }}
                        style={styles.creationThumb}
                        resizeMode="cover"
                      />
                      <View style={styles.creationBody}>
                        <Text style={styles.creationTitle} numberOfLines={1}>
                          {prod.title}
                        </Text>
                        <Text style={styles.creationPrice}>
                          ₹{Number(prod.price || 0).toLocaleString("en-IN")}
                        </Text>
                      </View>
                      <View style={styles.creationRight}>
                        <View
                          style={[
                            styles.statusPill,
                            isLive ? styles.statusLive : styles.statusPending,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              isLive
                                ? styles.statusLiveText
                                : styles.statusPendingText,
                            ]}
                          >
                            {isLive ? "LIVE" : "OUT"}
                          </Text>
                        </View>
                        <Text style={styles.creationSubMeta}>
                          {prod.views ?? 0} {tr("views", "వ్యూస్")}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Studio Tools Toggle & Sign Out */}
            <View style={styles.moreRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.moreBtn,
                  pressed && { opacity: 0.75 },
                ]}
                onPress={() => setMore((v) => !v)}
              >
                <Text style={styles.moreBtnText}>
                  {more
                    ? tr("Hide studio tools", "దాచు")
                    : tr("More studio tools", "ఇతర స్టూడియో సదుపాయాలు")}
                </Text>
                <Ionicons
                  name={more ? "chevron-up" : "chevron-down"}
                  size={16}
                  color={theme.colors.primary}
                />
              </Pressable>

              <Pressable
                accessibilityLabel="Sign out"
                style={({ pressed }) => [
                  styles.signOutIconBtn,
                  pressed && { opacity: 0.7 },
                ]}
                hitSlop={10}
                onPress={() => setSignOutModalVisible(true)}
              >
                <Ionicons
                  name="log-out-outline"
                  size={19}
                  color={theme.colors.primary}
                />
              </Pressable>
            </View>

            {more && (
              <>
                <View style={styles.metricsStripCard}>
                  <Pressable
                    style={styles.metricPill}
                    onPress={() => router.push("/seller-orders")}
                  >
                    <Text style={styles.metricPillNumber}>
                      {pendingOrders.length}
                    </Text>
                    <Text style={styles.metricPillLabel}>
                      {tr("Pending", "పెండింగ్")}
                    </Text>
                  </Pressable>
                  <View style={styles.metricPillDivider} />
                  <Pressable
                    style={styles.metricPill}
                    onPress={() => router.push("/seller-enquiries")}
                  >
                    <Text style={styles.metricPillNumber}>
                      {totalEnquiries}
                    </Text>
                    <Text style={styles.metricPillLabel}>
                      {tr("Inquiries", "ఎంక్వైరీలు")}
                    </Text>
                  </Pressable>
                  <View style={styles.metricPillDivider} />
                  <View style={styles.metricPill}>
                    <Text style={styles.metricPillNumber}>{totalViews}</Text>
                    <Text style={styles.metricPillLabel}>
                      {tr("Craft Views", "వ్యూస్")}
                    </Text>
                  </View>
                </View>

                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeadingFlush}>
                    {tr("Fulfillment Pipeline", "ఆర్డర్ డెలివరీ స్థితి")}
                  </Text>
                  <Pressable
                    onPress={() => router.push("/seller-orders")}
                    hitSlop={8}
                  >
                    <Text style={styles.sectionLink}>
                      {tr("View All →", "అన్నీ చూడండి →")}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.pipelineCard}>
                  {[
                    {
                      label: tr("Confirmed", "ధృవీకరణ"),
                      val: deliveryStatus.confirmed ?? 0,
                      bg: theme.colors.primaryLight,
                      color: theme.colors.primary,
                    },
                    {
                      label: tr("Packed", "ప్యాకింగ్"),
                      val: deliveryStatus.processing ?? 0,
                      bg: theme.colors.warningLight,
                      color: theme.colors.warning,
                    },
                    {
                      label: tr("Shipped", "రవాణా"),
                      val: deliveryStatus.shipped ?? 0,
                      bg: theme.colors.infoLight,
                      color: theme.colors.info,
                    },
                    {
                      label: tr("Delivered", "చేరింది"),
                      val: deliveryStatus.delivered ?? 0,
                      bg: theme.colors.successLight,
                      color: theme.colors.success,
                    },
                  ].map((st) => (
                    <View key={st.label} style={styles.stageItem}>
                      <View
                        style={[styles.stageBadge, { backgroundColor: st.bg }]}
                      >
                        <Text style={[styles.stageCount, { color: st.color }]}>
                          {st.val}
                        </Text>
                      </View>
                      <Text style={styles.stageName} numberOfLines={1}>
                        {st.label}
                      </Text>
                    </View>
                  ))}
                </View>

                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionHeadingFlush}>
                    {tr("Recent Orders", "ఇటీవలి ఆర్డర్లు")}
                  </Text>
                  <Pressable
                    onPress={() => router.push("/seller-orders")}
                    hitSlop={8}
                  >
                    <Text style={styles.sectionLink}>
                      {tr("Order List →", "జాబితా →")}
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
                        style={({ pressed }) => [
                          styles.orderCard,
                          pressed && { opacity: 0.88 },
                        ]}
                        onPress={() => router.push("/seller-orders")}
                      >
                        <View style={styles.orderTop}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={styles.orderId}>Order #{ord.id}</Text>
                            <Text style={styles.orderTitle} numberOfLines={1}>
                              {ord.product_title ||
                                `Handcrafted Item #${ord.product_id}`}
                            </Text>
                          </View>
                          <StatusBadge
                            status={ord.status || "CONFIRMED"}
                            type="order"
                          />
                        </View>
                        <View style={styles.orderBottom}>
                          <View style={styles.orderBuyerRow}>
                            <Ionicons
                              name="person-outline"
                              size={12}
                              color={theme.colors.inkMuted}
                            />
                            <Text style={styles.orderBuyer} numberOfLines={1}>
                              {ord.buyer_name || "Verified Patron"} (×
                              {ord.quantity || 1})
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

      <BottomNavigation role="seller" />

      {/* Sign-Out Modal */}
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
              <Ionicons
                name="log-out-outline"
                size={26}
                color={theme.colors.danger}
              />
            </View>
            <Text style={styles.signOutModalTitle}>Sign out of Studio?</Text>
            <Text style={styles.signOutModalBody}>
              You'll be taken back to the Buyer Marketplace. Your studio catalog
              and orders stay safe.
            </Text>
            <View style={styles.signOutModalActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.signOutCancelBtn,
                  pressed && { opacity: 0.8 },
                ]}
                onPress={() => setSignOutModalVisible(false)}
              >
                <Text style={styles.signOutCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.signOutConfirmBtn,
                  pressed && { opacity: 0.9 },
                ]}
                onPress={doSignOut}
              >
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
    backgroundColor: theme.colors.bg,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 28,
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    marginBottom: 14,
    gap: 10,
  },
  headerLeft: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  studioTitle: {
    fontSize: 23,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.5,
  },
  studioPill: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
  },
  studioPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: theme.colors.primary,
    letterSpacing: 0.6,
  },
  greetingSub: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    fontWeight: "500",
    marginTop: 2,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  langPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  langPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.xs,
  },
  bellAmberDot: {
    position: "absolute",
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.accent,
    borderWidth: 1.5,
    borderColor: theme.colors.surface,
  },
  loaderWrap: {
    paddingVertical: 110,
    alignItems: "center",
    justifyContent: "center",
  },
  heroOuter: {
    borderRadius: 24,
    marginBottom: 18,
    ...theme.shadows.md,
  },
  heroCard: {
    borderRadius: 24,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingVertical: 20,
    backgroundColor: theme.colors.primaryDark,
  },
  heroCardRadius: {
    borderRadius: 24,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 10,
  },
  heroMicBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(255,255,255,0.22)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  heroHeadline: {
    flex: 1,
    fontSize: 19,
    fontWeight: "800",
    color: theme.colors.white,
    letterSpacing: -0.3,
    lineHeight: 24,
  },
  heroDesc: {
    fontSize: 13,
    color: "rgba(255,246,238,0.92)",
    fontWeight: "500",
    marginBottom: 16,
    lineHeight: 18,
  },
  heroBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroStartPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: theme.radius.full,
  },
  heroStartText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.white,
  },
  heroArrowCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 11,
    marginBottom: 20,
  },
  quickTile: {
    width: "48.3%",
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    paddingHorizontal: 13,
    paddingVertical: 14,
    minHeight: 62,
    ...theme.shadows.sm,
  },
  quickTileIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTileLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  earningsCard: {
    backgroundColor: theme.colors.surface,
    marginBottom: 18,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 18,
    gap: 9,
    ...theme.shadows.sm,
  },
  earningsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 2,
  },
  earningsHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
  },
  earningsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  earningsKey: {
    fontSize: 13,
    fontWeight: "500",
    color: theme.colors.inkMuted,
    flex: 1,
  },
  earningsValPrimary: {
    fontSize: 16,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"],
  },
  earningsVal: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"],
  },
  earningsDivider: {
    height: 1,
    backgroundColor: theme.colors.borderLight,
    marginVertical: 2,
  },
  earningsNote: {
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.inkMuted,
    marginTop: 4,
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.3,
    marginBottom: 11,
  },
  sectionHeadingFlush: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.3,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 11,
    marginTop: 6,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  kpiRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 22,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 16,
    ...theme.shadows.sm,
  },
  kpiValue: {
    fontSize: 24,
    fontWeight: "800",
    color: theme.colors.ink,
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
    marginBottom: 10,
  },
  kpiFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    flexWrap: "wrap",
  },
  kpiLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: theme.colors.inkMuted,
  },
  kpiBadgeGreen: {
    backgroundColor: theme.colors.success,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: theme.radius.full,
  },
  kpiBadgeGreenText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: theme.colors.white,
  },
  kpiBadgeNeutral: {
    backgroundColor: theme.colors.cream,
  },
  kpiBadgeNeutralText: {
    color: theme.colors.inkMuted,
  },
  creationsList: {
    gap: 10,
    marginBottom: 10,
  },
  creationCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    padding: 12,
    gap: 12,
    ...theme.shadows.sm,
  },
  creationThumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
  },
  creationBody: {
    flex: 1,
    gap: 4,
  },
  creationTitle: {
    fontSize: 14.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  creationPrice: {
    fontSize: 14,
    fontWeight: "800",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"],
  },
  creationRight: {
    alignItems: "flex-end",
    gap: 6,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  statusLive: {
    backgroundColor: theme.colors.success,
  },
  statusPending: {
    backgroundColor: theme.colors.accent,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  statusLiveText: {
    color: theme.colors.white,
  },
  statusPendingText: {
    color: theme.colors.ink,
  },
  creationSubMeta: {
    fontSize: 11,
    fontWeight: "500",
    color: theme.colors.inkMuted,
  },
  emptyCraftBox: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    marginBottom: 12,
    ...theme.shadows.xs,
  },
  emptyCraftIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  emptyCraftTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 4,
  },
  emptyCraftText: {
    fontSize: 12.5,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 18,
  },
  moreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
    marginBottom: 4,
  },
  moreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 48,
    paddingVertical: 12,
    paddingRight: 12,
  },
  moreBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  signOutIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs,
  },
  metricsStripCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginBottom: 16,
    ...theme.shadows.xs,
  },
  metricPill: {
    flex: 1,
    alignItems: "center",
  },
  metricPillNumber: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"],
  },
  metricPillLabel: {
    fontSize: 11,
    color: theme.colors.inkMuted,
    fontWeight: "600",
    marginTop: 2,
  },
  metricPillDivider: {
    width: 1,
    height: 26,
    backgroundColor: theme.colors.borderLight,
  },
  pipelineCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
    ...theme.shadows.sm,
  },
  stageItem: {
    flex: 1,
    alignItems: "center",
  },
  stageBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  stageCount: {
    fontSize: 15.5,
    fontWeight: "800",
  },
  stageName: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  ordersList: {
    gap: 10,
    marginBottom: 16,
  },
  orderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm,
  },
  orderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  orderId: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.inkMuted,
  },
  orderTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
    marginTop: 2,
  },
  orderBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderLight,
    paddingTop: 8,
  },
  orderBuyerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flex: 1,
  },
  orderBuyer: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    flexShrink: 1,
  },
  orderPrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
    fontVariant: ["tabular-nums"],
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28, 25, 23, 0.45)",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 32,
  },
  signOutModal: {
    width: "92%",
    backgroundColor: theme.colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
    ...theme.shadows.lg,
  },
  signOutIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: theme.colors.dangerLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  signOutModalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.ink,
    marginBottom: 6,
    textAlign: "center",
  },
  signOutModalBody: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  signOutModalActions: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
  },
  signOutCancelBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.cream,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  signOutCancelText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  signOutConfirmBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  signOutConfirmText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});
