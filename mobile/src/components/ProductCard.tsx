import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  Image,
  StyleSheet,
  Pressable,
  ViewStyle
} from "react-native";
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
  style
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
  const stock = Number(product.stock) || 0;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && { opacity: theme.press.opacity, transform: [{ scale: 0.985 }] },
        style
      ]}
      onPress={() =>
        router.push({
          pathname: "/product",
          params: { id: String(product.id) }
        } as any)
      }
      accessibilityRole="button"
      accessibilityLabel={product.title}
    >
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
            pressed && { transform: [{ scale: 0.9 }] }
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
            color={wish ? theme.colors.danger : theme.colors.inkMuted}
          />
        </Pressable>

        {product.category && (
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryBadgeText} numberOfLines={1}>
              {product.category}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.info}>
        <Text style={styles.artisanName} numberOfLines={1}>
          {product.artisan_name || "HERITAGE ARTISAN"}
        </Text>

        <Text style={styles.title} numberOfLines={2}>
          {product.title || "Handmade Indian Craft"}
        </Text>

        <View style={styles.priceRow}>
          <Text style={styles.price}>₹{price.toLocaleString("en-IN")}</Text>

          {stock > 0 ? (
            <View style={styles.stockBadge}>
              <Text style={styles.stockText}>{stock} left</Text>
            </View>
          ) : (
            <View style={styles.outOfStockBadge}>
              <Text style={styles.outOfStockText}>Pre-Order</Text>
            </View>
          )}
        </View>

        <View style={styles.shippingRow}>
          <Ionicons name="shield-checkmark-outline" size={12} color={theme.colors.success} />
          <Text style={styles.shippingBadge} numberOfLines={1}>
            Direct Artisan • ONDC
          </Text>
        </View>
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.addBtn,
          pressed && { opacity: theme.press.opacity, transform: [{ scale: 0.97 }] }
        ]}
        onPress={(e) => {
          e.stopPropagation();
          handleQuickAdd();
        }}
        accessibilityRole="button"
        accessibilityLabel="Add to Bag"
      >
        <Ionicons name="bag-handle-outline" size={14} color={theme.colors.white} style={{ marginRight: 5 }} />
        <Text style={styles.addBtnText}>Add to Bag</Text>
      </Pressable>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadows.sm,
    marginBottom: theme.spacing.md
  },
  imageBox: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: theme.colors.surfaceMuted,
    position: "relative"
  },
  image: {
    width: "100%",
    height: "100%"
  },
  heartBtn: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    alignItems: "center",
    justifyContent: "center",
    ...theme.shadows.sm
  },
  heartBtnActive: {
    backgroundColor: theme.colors.dangerLight
  },
  categoryBadge: {
    position: "absolute",
    bottom: 8,
    left: 8,
    maxWidth: "82%",
    backgroundColor: "rgba(28, 25, 23, 0.78)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full
  },
  categoryBadgeText: {
    color: theme.colors.white,
    fontSize: 10.5,
    fontWeight: theme.typography.weights.bold
  },
  info: {
    padding: 12
  },
  artisanName: {
    fontSize: 10.5,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.primary,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 3
  },
  title: {
    fontSize: theme.typography.sizes.md,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.ink,
    lineHeight: 19,
    minHeight: 38
  },
  priceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    marginTop: 8
  },
  price: {
    fontSize: theme.typography.sizes.lg,
    fontWeight: theme.typography.weights.extrabold,
    color: theme.colors.ink
  },
  stockBadge: {
    backgroundColor: theme.colors.successLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.full
  },
  stockText: {
    fontSize: 10.5,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.success
  },
  outOfStockBadge: {
    backgroundColor: theme.colors.warningLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: theme.radius.full
  },
  outOfStockText: {
    fontSize: 10.5,
    fontWeight: theme.typography.weights.bold,
    color: theme.colors.warning
  },
  shippingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 6
  },
  shippingBadge: {
    fontSize: 10.5,
    color: theme.colors.inkMuted,
    fontWeight: theme.typography.weights.medium,
    flexShrink: 1
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.primary,
    marginHorizontal: 12,
    marginBottom: 12,
    minHeight: 38,
    paddingVertical: 9,
    borderRadius: 12,
    ...theme.shadows.sm
  },
  addBtnText: {
    color: theme.colors.white,
    fontSize: 12,
    fontWeight: theme.typography.weights.bold
  }
});
