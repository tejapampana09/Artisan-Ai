import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  useWindowDimensions,
  Share,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons, Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api, BASE_URL } from "../src/api";
import { CraftBanner } from "../src/components/CraftBanner";
import { theme } from "../src/theme";
import { getSession, getUserProfilePhoto } from "../src/storage";
import { addToCart, getCartCount, subscribeCart } from "../src/cart";
import { getWishlist, subscribeWishlist, toggleWishlist } from "../src/wishlist";
import { addRecentlyViewed } from "../src/recentlyViewed";
import {
  BottomNavigation,
  useAutoHideNav,
  LanguageSelectorModal,
  DeliveryAddressModal,
  RecentlyViewedCarousel,
  ArtisanLogoLoader,
} from "../src/components";
import { subscribeNotifications } from "../src/notifications";
import { useI18n } from "../src/i18n";
import { useRoleGuard } from "../src/authGuard";
import { getActiveDeliveryAddress } from "../src/address";

const CACHE_KEY = "artisan_cached_marketplace_products";
const FALLBACK_CATEGORIES = [
  "All Crafts",
  "Handicraft",
  "Apparel & Sarees",
  "Jewellery & Metalware",
  "Home & Living",
];

function getLocalizedProductTitle(item: any, lang: string): string {
  if (lang !== "en" && item?.translations) {
    try {
      const trans =
        typeof item.translations === "string"
          ? JSON.parse(item.translations)
          : item.translations;
      if (trans && trans[lang] && trans[lang].title) {
        const title = trans[lang].title;
        const desc = trans[lang].description || "";
        const hasDevanagari =
          /[\u0900-\u097F]/.test(title) || /[\u0900-\u097F]/.test(desc);
        if (!((lang === "te" || lang === "ta" || lang === "bn") && hasDevanagari)) {
          return title;
        }
      }
    } catch {}
  }
  return item?.title || "Handcrafted Product";
}

export default function BuyerScreen() {
  useRoleGuard("buyer");
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 365 || fontScale > 1.15;
  const { navVisible, onScroll, scrollEventThrottle } = useAutoHideNav();
  const { language, t, getCategory } = useI18n();
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const params = useLocalSearchParams<{ category?: string; search?: string }>();
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All Crafts");
  const [sortBy, setSortBy] = useState<
    "POPULAR" | "PRICE_LOW" | "PRICE_HIGH" | "UNDER_2000"
  >("POPULAR");
  const [savedProductIds, setSavedProductIds] = useState<Set<number>>(new Set());
  const [cartCount, setCartCount] = useState(0);
  const [addedToast, setAddedToast] = useState("");
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [userName, setUserName] = useState("Explorer");
  const [userPhoto, setUserPhoto] = useState<string | null>(null);
  const [userAddress, setUserAddress] = useState("");
  const [deliveryModalVisible, setDeliveryModalVisible] = useState(false);

  const categories = useMemo(() => {
    const raw = Array.from(
      new Set(products.map((p) => (p.category || "").trim()).filter(Boolean))
    );
    return ["All Crafts", ...(raw.length > 0 ? raw : FALLBACK_CATEGORIES.slice(1))];
  }, [products]);

  useEffect(() => {
    if (typeof params.category === "string" && params.category) {
      const match = categories.find(
        (c) => c.toLowerCase() === (params.category || "").toLowerCase()
      );
      setSelectedCategory(match || params.category);
    }
    if (typeof params.search === "string" && params.search) {
      setSearchQuery(params.search);
    }
  }, [params.category, params.search, categories]);

  const loadUserProfileAndAddress = async () => {
    try {
      const photo = await getUserProfilePhoto();
      const sess = await getSession("MARKETPLACE");
      setUserAddress("");
      setUserName("Explorer");
      if (photo) {
        setUserPhoto(photo);
      } else if (sess?.user?.avatar_url && !String(sess.user.avatar_url).includes(".svg")) {
        setUserPhoto(sess.user.avatar_url);
      } else {
        setUserPhoto(null);
      }

      if (sess?.user) {
        const name = sess.user.full_name || sess.user.name || sess.user.username;
        if (name) setUserName(name.split(" ")[0]);
      }
      const activeAddr = await getActiveDeliveryAddress();
      if (activeAddr) {
        if (activeAddr.name) setUserName(activeAddr.name.split(" ")[0]);
        setUserAddress(
          `${activeAddr.addressLine}${activeAddr.pincode ? `, ${activeAddr.pincode}` : ""}`
        );
      }
    } catch {}
  };

  useFocusEffect(
    useCallback(() => {
      loadUserProfileAndAddress();
      updateCart();
      getWishlist().then(items => setSavedProductIds(new Set(items.map(item => item.id)))).catch(() => {});
    }, [])
  );

  useEffect(() => {
    loadProducts();
    updateCart();
    loadUserProfileAndAddress();
    getWishlist()
      .then((items) => setSavedProductIds(new Set(items.map((item) => item.id))))
      .catch(() => {});
    const unsub = subscribeCart(() => updateCart());
    const unsubWishlist = subscribeWishlist(() => {
      getWishlist()
        .then((items) => setSavedProductIds(new Set(items.map((item) => item.id))))
        .catch(() => {});
    });
    const unsubNotifs = subscribeNotifications((_, count) => setUnreadNotifs(count));
    return () => {
      unsub();
      unsubWishlist();
      unsubNotifs();
    };
  }, []);

  const updateCart = async () => {
    try {
      const count = await getCartCount();
      setCartCount(count);
    } catch {}
  };

  const loadProducts = async () => {
    try {
      const cached = await AsyncStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setProducts(parsed);
          setLoading(false);
        }
      }
    } catch {}

    try {
      const data = await api.products();
      if (Array.isArray(data) && data.length > 0) {
        setProducts(data);
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(data)).catch(() => {});
      }
    } catch (err) {
      console.warn("Failed to fetch fresh products:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleToggleSave = async (product: any) => {
    await toggleWishlist(product);
  };

  const handleQuickAdd = async (product: any) => {
    await addToCart(product, 1);
    setAddedToast(t("addedToBag"));
    setTimeout(() => setAddedToast(""), 2200);
  };

  const filteredProducts = useMemo(() => {
    let list = products.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (p.title && p.title.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.materials && p.materials.toLowerCase().includes(q)) ||
        (p.artisan_name && p.artisan_name.toLowerCase().includes(q));

      const matchesCat =
        selectedCategory === "All Crafts" ||
        (p.category &&
          p.category.toLowerCase().includes(selectedCategory.toLowerCase()));

      return matchesSearch && matchesCat;
    });

    if (sortBy === "PRICE_LOW") {
      list = [...list].sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
    } else if (sortBy === "PRICE_HIGH") {
      list = [...list].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
    } else if (sortBy === "UNDER_2000") {
      list = list.filter((p) => (Number(p.price) || 0) <= 2000);
    }
    return list;
  }, [products, searchQuery, selectedCategory, sortBy]);

  const trendingProducts = useMemo(() => products.slice(0, 5), [products]);

  const renderProductItem = ({ item }: { item: any }) => {
    const isSaved = savedProductIds.has(item.id);
    const hasDiscount = item.original_price && item.original_price > item.price;
    const ratingVal = Number(item.rating || item.avg_rating || 0);
    const originLabel =
      item.artisan_city ||
      item.origin ||
      item.artisan_name ||
      getCategory(item.category || "Handcrafted");

    return (
      <Pressable
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] }]}
        onPress={() => {
          addRecentlyViewed(item);
          router.push({
            pathname: "/product",
            params: { id: String(item.id) },
          } as any);
        }}
      >
        {/* Clean Editorial Photo Frame */}
        <View style={styles.imageWrap}>
          <View style={styles.imageBox}>
            <Image
              source={{
                uri:
                  item.enhanced_image_url ||
                  item.image_url ||
                  "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=400",
              }}
              style={styles.productImg}
              resizeMode="cover"
            />

            <Pressable
              style={[styles.heartBtn, isSaved && styles.heartBtnActive]}
              onPress={async (e) => {
                e.stopPropagation();
                await handleToggleSave(item);
              }}
              hitSlop={8}
              accessibilityLabel="Toggle wishlist"
            >
              <Ionicons
                name={isSaved ? "heart" : "heart-outline"}
                size={16}
                color={isSaved ? theme.colors.danger : theme.colors.ink}
              />
            </Pressable>

            <Pressable
              style={styles.shareBtn}
              onPress={async (e) => {
                e.stopPropagation();
                try {
                  const url = `${BASE_URL}/#craft-${item.id}`;
                  await Share.share({
                    title: item.title,
                    message: `Discover "${item.title}" handcrafted by master Indian artisans on Artisan AI (₹${Number(item.price).toLocaleString("en-IN")})!\n\nView craft: ${url}`,
                  });
                } catch {}
              }}
              hitSlop={8}
              accessibilityLabel="Share craft"
            >
              <Feather name="share-2" size={12} color={theme.colors.inkMuted} />
            </Pressable>
          </View>
        </View>

        {/* Airy Editorial Product Info */}
        <View style={styles.cardInfo}>
          <View style={styles.metaRow}>
            <Text style={styles.originText} numberOfLines={1}>
              {originLabel}
            </Text>
            {ratingVal > 0 && (
              <View style={styles.ratingInline}>
                <Text style={styles.ratingNum}>{ratingVal.toFixed(1)}</Text>
                <Ionicons name="star" size={11} color={theme.colors.accent} />
              </View>
            )}
          </View>

          <Text style={styles.cardTitle} numberOfLines={2}>
            {getLocalizedProductTitle(item, language)}
          </Text>

          <View style={styles.priceFooter}>
            <View style={styles.priceCol}>
              <Text style={styles.priceText}>
                ₹{Number(item.price || 0).toLocaleString("en-IN")}
              </Text>
              {hasDiscount && (
                <Text style={styles.origPriceText}>
                  ₹{Number(item.original_price).toLocaleString("en-IN")}
                </Text>
              )}
            </View>

            <Pressable
              style={({ pressed }) => [styles.quickAddBtn, pressed && { opacity: 0.85, transform: [{ scale: 0.92 }] }]}
              onPress={(e) => {
                e.stopPropagation();
                handleQuickAdd(item);
              }}
              hitSlop={6}
              accessibilityLabel={t("addToCart")}
            >
              <Ionicons name="add" size={18} color={theme.colors.white} />
            </Pressable>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StatusBar barStyle="dark-content" backgroundColor={theme.colors.bg} />

      <LanguageSelectorModal
        visible={langModalVisible}
        onClose={() => setLangModalVisible(false)}
      />

      <DeliveryAddressModal
        visible={deliveryModalVisible}
        onClose={() => {
          setDeliveryModalVisible(false);
          loadUserProfileAndAddress();
        }}
        onAddressSelected={(addr) => {
          if (addr.name) setUserName(addr.name.split(" ")[0]);
          setUserAddress(
            `${addr.addressLine}${addr.pincode ? `, ${addr.pincode}` : ""}`
          );
        }}
      />

      {/* Added to Bag Toast */}
      {addedToast ? (
        <View style={styles.toast}>
          <Ionicons
            name="checkmark-circle"
            size={16}
            color="#FFFFFF"
            style={{ marginRight: 6 }}
          />
          <Text style={styles.toastText}>{addedToast}</Text>
        </View>
      ) : null}

      <FlatList
        data={loading ? [] : filteredProducts}
        keyExtractor={(item, index) => String(item.id ?? index)}
        numColumns={2}
        columnWrapperStyle={styles.columnWrapper}
        contentContainerStyle={styles.listContent}
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          loadProducts();
        }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {/* Editorial Brand Header */}
            <View style={styles.topHeader}>
              <View style={styles.brandGroup}>
                <Image
                  source={require("../assets/clean-logo-mark.png")}
                  style={styles.brandLogo}
                  resizeMode="contain"
                />
                <Text style={[styles.brandTitle, compact && { fontSize: 19 }]} adjustsFontSizeToFit numberOfLines={1}>Artisan AI</Text>
              </View>

              <View style={styles.topActions}>
                <Pressable accessibilityRole="button" accessibilityLabel={t("appLanguage")}
                  onPress={() => setLangModalVisible(true)} style={styles.langSwitch}>
                  {!compact && <Ionicons name="globe-outline" size={17} color={theme.colors.primary} />}
                  <Text style={styles.langText}>{language.toUpperCase()}</Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.iconCircleBtn, pressed && { opacity: 0.75 }]}
                  onPress={() => router.push("/notifications" as any)}
                  hitSlop={6}
                  accessibilityLabel="Notifications"
                >
                  <Ionicons
                    name="notifications-outline"
                    size={20}
                    color={theme.colors.ink}
                  />
                  {unreadNotifs > 0 && (
                    <View style={styles.notifDot} />
                  )}
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.avatarCircleBtn, pressed && { opacity: 0.8 }]}
                  onPress={() => router.push("/settings" as any)}
                  hitSlop={6}
                  accessibilityLabel="Account and settings"
                >
                  {userPhoto ? (
                    <Image
                      source={{ uri: userPhoto }}
                      style={styles.headerAvatarImg}
                    />
                  ) : (
                    <Ionicons
                      name="person-outline"
                      size={18}
                      color={theme.colors.ink}
                    />
                  )}
                </Pressable>
              </View>
            </View>

            {/* Subtle Delivery Strip */}
            <Pressable
              style={styles.addressStrip}
              onPress={() => setDeliveryModalVisible(true)}
              hitSlop={6}
            >
              <Ionicons
                name="location-outline"
                size={13}
                color={theme.colors.primary}
              />
              <Text style={styles.addressStripText} numberOfLines={1}>
                {userAddress
                  ? `${userName} · ${userAddress}`
                  : language === "te" ? `${userName} · చిరునామా ఎంచుకోండి` : `Deliver to ${userName} · Set location`}
              </Text>
              <Ionicons
                name="chevron-down"
                size={12}
                color={theme.colors.inkMuted}
              />
            </Pressable>

            {/* Search and filters */}
            <View style={styles.searchBarRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.searchInputPill,
                  pressed && { opacity: 0.88 },
                ]}
                onPress={() => router.push("/search" as any)}
              >
                <Ionicons
                  name="search-outline"
                  size={19}
                  color={theme.colors.inkMuted}
                  style={{ marginRight: 10 }}
                />
                <Text style={styles.searchPlaceholder} numberOfLines={1}>
                  {language === "en" ? "Search crafts and artisans" : t("searchCraftsPlaceholder")}
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.filterSquareBtn,
                  showFilters && styles.filterSquareBtnActive,
                  pressed && { opacity: 0.88, transform: [{ scale: 0.96 }] },
                ]}
                onPress={() => setShowFilters((v) => !v)}
                accessibilityLabel="Sort and filter"
              >
                <Ionicons
                  name="options-outline"
                  size={21}
                  color={theme.colors.white}
                />
              </Pressable>
            </View>

            {/* Collapsible Sort Pills */}
            {showFilters && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sortScroll}
              >
                {(
                  [
                    { id: "POPULAR", label: t("popular") },
                    { id: "PRICE_LOW", label: t("lowToHigh") },
                    { id: "PRICE_HIGH", label: t("highToLow") },
                    { id: "UNDER_2000", label: t("under2000") },
                  ] as const
                ).map((s) => {
                  const isCurrent = sortBy === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setSortBy(s.id)}
                      style={[
                        styles.sortChip,
                        isCurrent && styles.sortChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.sortChipText,
                          isCurrent && styles.sortChipTextActive,
                        ]}
                      >
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {!searchQuery && selectedCategory === "All Crafts" && (
              <View style={styles.hero}>
                <CraftBanner
                  eyebrow={language === "te" ? "కళల పటం" : "CRAFT ATLAS"}
                  title={language === "te" ? "భారతీయ హస్తకళలు" : "Handmade in India"}
                  action={language === "te" ? "పటం చూడండి" : "Explore map"}
                  onPress={() => router.push("/craft-map")}
                />
              </View>
            )}

            {/* Categories */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catScroll}
            >
              {categories.map((c) => {
                const isSelected =
                  selectedCategory.toLowerCase() === c.toLowerCase();
                const label = c === "All Crafts" ? t("allCrafts") : getCategory(c);
                return (
                  <Pressable
                    key={"cat-" + c}
                    accessibilityRole="tab" accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelectedCategory(c)}
                    style={[
                      styles.catPill,
                      isSelected && styles.catPillActive,
                    ]}
                  >
                    {isSelected && <Ionicons name={c === "All Crafts" ? "grid" : "checkmark"} size={14} color={theme.colors.white} />}
                    <Text
                      style={[
                        styles.catPillText,
                        isSelected && styles.catPillTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Featured Crafts Header */}
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle} numberOfLines={2}>
                  {selectedCategory === "All Crafts"
                    ? (language === "te" ? "ఎంచుకున్న కళలు" : "Featured crafts")
                    : `${getCategory(selectedCategory)}`}
                </Text>
              </View>
              <Pressable
                onPress={() => router.push("/search" as any)}
                hitSlop={8}
              >
                <Text style={styles.sectionAction}>
                  {selectedCategory === "All Crafts"
                    ? `${language === "te" ? "అన్నీ" : "See all"} (${filteredProducts.length})`
                    : `${filteredProducts.length} items`}
                </Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={renderProductItem}
        ListFooterComponent={
          !loading ? (
            <View style={styles.footerWrap}>
              {!searchQuery &&
                selectedCategory === "All Crafts" &&
                trendingProducts.length > 0 && (
                  <View style={styles.trendingSection}>
                    <View style={styles.sectionHeader}>
                      <View style={styles.sectionTitleRow}>
                        <Text style={styles.sectionTitle} numberOfLines={2}>
                          {t("trendingAcrossIndia")}
                        </Text>
                      </View>
                      <Text style={styles.trendingSub}>
                        {t("highArtisanDemand")}
                      </Text>
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.trendingScroll}
                    >
                      {trendingProducts.map((p) => (
                        <Pressable
                          key={"trend-" + p.id}
                          style={({ pressed }) => [
                            styles.trendCard,
                            pressed && { opacity: 0.9 },
                          ]}
                          onPress={() => {
                            addRecentlyViewed(p);
                            router.push({
                              pathname: "/product",
                              params: { id: String(p.id) },
                            } as any);
                          }}
                        >
                          <Image
                            source={{ uri: p.enhanced_image_url || p.image_url }}
                            style={styles.trendImg}
                            resizeMode="cover"
                          />
                          <Text style={styles.trendTitle} numberOfLines={1}>
                            {getLocalizedProductTitle(p, language)}
                          </Text>
                          <Text style={styles.trendPrice}>
                            ₹{Number(p.price || 0).toLocaleString("en-IN")}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                )}

              <RecentlyViewedCarousel
                onAddedToCart={(title) => {
                  setAddedToast(`Added "${title}" to Bag`);
                  setTimeout(() => setAddedToast(""), 2500);
                }}
              />
            </View>
          ) : null
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.loaderWrap}>
              <ArtisanLogoLoader size={62} />
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconCircle}>
                <Ionicons
                  name="search-outline"
                  size={30}
                  color={theme.colors.primary}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {searchQuery
                  ? `No crafts matching "${searchQuery}"`
                  : "No crafts found"}
              </Text>
              <Text style={styles.emptyText}>
                Try adjusting your category filter or explore all handcrafted
                collections.
              </Text>
              {(searchQuery || selectedCategory !== "All Crafts") && (
                <Pressable
                  style={styles.resetBtn}
                  onPress={() => {
                    setSearchQuery("");
                    setSelectedCategory("All Crafts");
                  }}
                >
                  <Text style={styles.resetBtnText}>View All Crafts</Text>
                </Pressable>
              )}
            </View>
          )
        }
      />

      <BottomNavigation role="buyer" visible={navVisible} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: theme.colors.bg,
  },
  topHeader: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 10, gap: 8,
  },
  brandGroup: { flexDirection: "row", flex: 1, gap: 7, alignItems: "center" },
  brandLogo: { width: 34, height: 38 },
  brandTitle: { ...theme.typography.display, fontSize: 24, color: theme.colors.forest, flexShrink: 1 },
  topActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  langSwitch: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, height: 40, backgroundColor: theme.colors.primaryLight, borderRadius: 20 },
  langText: { fontSize: 12, fontWeight: "800", color: theme.colors.primary },
  iconCircleBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.surface, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.colors.border },
  notifDot: {
    position: "absolute",
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
    borderWidth: 1.5,
    borderColor: theme.colors.surface,
  },
  avatarCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.colors.cream,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  headerAvatarImg: {
    width: "100%",
    height: "100%",
  },
  addressStrip: { flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 17, minHeight: 40, marginBottom: 5 },
  addressStripText: { fontSize: 12.5, fontWeight: "600", flexShrink: 1, color: theme.colors.inkMuted },
  searchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 14,
  },
  searchInputPill: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: theme.colors.surface, borderRadius: 16, minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderColor: theme.colors.border },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13.5,
    color: theme.colors.inkMuted,
    fontWeight: "500",
  },
  filterSquareBtn: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.sm,
  },
  filterSquareBtnActive: {
    backgroundColor: theme.colors.primaryDark,
  },
  sortScroll: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 8,
  },
  sortChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sortChipActive: {
    backgroundColor: theme.colors.ink,
    borderColor: theme.colors.ink,
  },
  sortChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: theme.colors.inkMuted,
  },
  sortChipTextActive: {
    color: theme.colors.white,
    fontWeight: "700",
  },
  hero: { paddingHorizontal: 16, marginBottom: 18 },
  catScroll: { paddingHorizontal: 16, gap: 8, paddingBottom: 20 },
  catPill: {
    flexDirection: "row", gap: 6, alignItems: "center", minHeight: 38,
    paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1, borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface, borderRadius: 22,
  },
  catPillActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  catPillText: { fontSize: 13, color: theme.colors.inkMuted, fontWeight: "600" },
  catPillTextActive: { color: theme.colors.white },
  sectionHeader: {
    flexDirection: "row", alignItems: "center", gap: 8,
    justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 12,
  },
  sectionTitleRow: { flex: 1 },
  sectionTitle: { ...theme.typography.display, fontSize: 22, color: theme.colors.forest },
  sectionAction: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.primary,
  },
  listContent: {
    paddingBottom: 112,
  },
  columnWrapper: {
    paddingHorizontal: 16,
    justifyContent: "space-between",
    marginBottom: 14,
  },
  card: {
    width: "48%",
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    overflow: "hidden",
    ...theme.shadows.sm,
  },
  imageWrap: { padding: 0 },
  imageBox: { position: "relative", width: "100%", aspectRatio: 1, overflow: "hidden", backgroundColor: theme.colors.surfaceMuted },
  productImg: {
    width: "100%",
    height: "100%",
  },
  heartBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs,
  },
  heartBtnActive: {
    backgroundColor: theme.colors.dangerLight,
  },
  shareBtn: {
    position: "absolute",
    top: 8,
    left: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255, 255, 255, 0.88)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardInfo: {
    paddingHorizontal: 11,
    paddingTop: 9,
    paddingBottom: 11,
    flex: 1,
    justifyContent: "space-between",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    marginBottom: 3,
  },
  originText: {
    fontSize: 11,
    fontWeight: "500",
    color: theme.colors.inkMuted,
    flex: 1,
  },
  ratingInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  ratingNum: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: theme.colors.ink, lineHeight: 20, minHeight: 40 },
  priceFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  priceCol: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 5,
    flexWrap: "wrap",
    flex: 1,
  },
  priceText: { fontSize: 16, fontWeight: "800", color: theme.colors.primary, fontVariant: ["tabular-nums"], flexShrink: 1 },
  origPriceText: {
    fontSize: 11,
    color: theme.colors.inkLight,
    textDecorationLine: "line-through",
    fontVariant: ["tabular-nums"],
  },
  quickAddBtn: { width: 36, height: 36, borderRadius: 13, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" },
  footerWrap: {
    paddingTop: 10,
    paddingBottom: 24,
  },
  trendingSection: {
    marginBottom: 16,
  },
  trendingSub: {
    fontSize: 11.5,
    color: theme.colors.inkMuted,
    fontWeight: "600",
  },
  trendingScroll: {
    paddingHorizontal: 16,
    gap: 12,
  },
  trendCard: {
    width: 142,
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    padding: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm,
  },
  trendImg: {
    width: "100%",
    height: 108,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: theme.colors.cream,
  },
  trendTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.ink,
    paddingHorizontal: 2,
  },
  trendPrice: {
    fontSize: 13.5,
    fontWeight: "800",
    color: theme.colors.primary,
    marginTop: 2,
    paddingHorizontal: 2,
    fontVariant: ["tabular-nums"],
  },
  loaderWrap: {
    paddingVertical: 72,
    alignItems: "center",
    justifyContent: "center",
  },
  toast: {
    position: "absolute",
    bottom: 98,
    alignSelf: "center",
    zIndex: 1000,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: theme.colors.ink,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
    ...theme.shadows.lg,
  },
  toastText: {
    color: theme.colors.white,
    fontSize: 12.5,
    fontWeight: "700",
  },
  emptyBox: {
    paddingVertical: 56,
    paddingHorizontal: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: theme.colors.ink,
    textAlign: "center",
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.inkMuted,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 19,
  },
  resetBtn: {
    marginTop: 18,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: theme.radius.full,
  },
  resetBtnText: {
    color: theme.colors.white,
    fontSize: 13,
    fontWeight: "700",
  },
});
