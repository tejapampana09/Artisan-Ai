import React, { useState, useEffect } from "react";
import { View, Text, Image, StyleSheet, Pressable, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { theme } from "../theme";
import { addToCart } from "../cart";
import { isWishlisted, toggleWishlist, subscribeWishlist } from "../wishlist";

interface ProductCardProps {
  product: any;
  onQuickAddToast?: (msg: string) => void;
  style?: ViewStyle;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  onQuickAddToast,
  style,
}) => {
  const [wish, setWish] = useState(false);

  useEffect(() => {
    isWishlisted(product.id).then(setWish).catch(() => {});
    const unsub = subscribeWishlist(() => {
      isWishlisted(product.id).then(setWish).catch(() => {});
    });
    return () => unsub();
  }, [product.id]);

  const handleToggleWish = async () => {
    const isNow = await toggleWishlist(product);
    setWish(isNow);
  };

  const handleQuickAdd = async () => {
    await addToCart(product, 1);
    onQuickAddToast?.(`Added "${product.title || "Craft"}" to Bag`);
  };

  const imageUrl =
    product.enhanced_image_url ||
    product.image_url ||
    "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=500";

  const price = Number(product.price) || 0;
  const ratingVal = Number(product.rating || product.avg_rating || 0);
  const originLabel =
    product.artisan_city ||
    product.origin ||
    product.artisan_name ||
    product.category ||
    "Handcrafted";

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && { opacity: 0.94, transform: [{ scale: 0.985 }] },
        style,
      ]}
      onPress={() =>
        router.push({
          pathname: "/product",
          params: { id: String(product.id) },
        } as any)
      }
      accessibilityRole="button"
      accessibilityLabel={product.title}
    >
      <View style={styles.imageWrap}>
        <View style={styles.imageBox}>
          <Image
            source={{ uri: imageUrl }}
            style={styles.image}
            resizeMode="cover"
          />

          <Pressable
            style={({ pressed }) => [
              styles.heartBtn,
              wish && styles.heartBtnActive,
              pressed && { transform: [{ scale: 0.9 }] },
            ]}
            onPress={(e) => {
              e.stopPropagation();
              handleToggleWish();
            }}
            hitSlop={8}
            accessibilityLabel="Save to Wishlist"
          >
            <Ionicons
              name={wish ? "heart" : "heart-outline"}
              size={16}
              color={wish ? theme.colors.danger : theme.colors.ink}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.info}>
        <View style={styles.metaRow}>
          <Text style={styles.originText} numberOfLines={1}>
            {originLabel}
          </Text>
          {ratingVal > 0 && (
            <View style={styles.ratingRow}>
              <Text style={styles.ratingText}>{ratingVal.toFixed(1)}</Text>
              <Ionicons name="star" size={11} color={theme.colors.accent} />
            </View>
          )}
        </View>

        <Text style={styles.title} numberOfLines={2}>
          {product.title || "Handmade Indian Craft"}
        </Text>

        <View style={styles.priceFooter}>
          <Text style={styles.price}>₹{price.toLocaleString("en-IN")}</Text>

          <Pressable
            style={({ pressed }) => [
              styles.addCircleBtn,
              pressed && { opacity: 0.85, transform: [{ scale: 0.92 }] },
            ]}
            onPress={(e) => {
              e.stopPropagation();
              handleQuickAdd();
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Add to Bag"
          >
            <Ionicons name="add" size={18} color={theme.colors.white} />
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm,
    marginBottom: theme.spacing.md,
  },
  imageWrap: {
    padding: 8,
    paddingBottom: 0,
  },
  imageBox: {
    width: "100%",
    aspectRatio: 1.04,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: theme.colors.cream,
    position: "relative",
  },
  image: {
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
  info: {
    paddingHorizontal: 11,
    paddingTop: 9,
    paddingBottom: 11,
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
    flex: 1,
    fontSize: 11,
    fontWeight: "500",
    color: theme.colors.inkMuted,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: "700",
    color: theme.colors.ink,
  },
  title: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.ink,
    lineHeight: 18,
    minHeight: 36,
  },
  priceFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  price: {
    fontSize: 15.5,
    fontWeight: "800",
    color: theme.colors.ink,
    fontVariant: ["tabular-nums"],
  },
  addCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.xs,
  },
});
