import AsyncStorage from "@react-native-async-storage/async-storage";

import { collectionKey, readItems, WISHLIST_KEY } from "./buyerCollections";

export interface WishlistItem {
  id: number;
  title: string;
  price: number;
  image_url?: string;
  category?: string;
  artisan_name?: string;
  saved_at: string;
}

let wishlistListeners: (() => void)[] = [];

export function subscribeWishlist(listener: () => void) {
  wishlistListeners.push(listener);
  return () => {
    wishlistListeners = wishlistListeners.filter((l) => l !== listener);
  };
}

function notifyListeners() {
  wishlistListeners.forEach((l) => l());
}

export async function getWishlist(): Promise<WishlistItem[]> {
  try {
    return await readItems<WishlistItem>(await collectionKey(WISHLIST_KEY));
  } catch {
    return [];
  }
}

export async function isWishlisted(productId: number): Promise<boolean> {
  const key = await collectionKey(WISHLIST_KEY);
  const list = await readItems<WishlistItem>(key);
  return list.some((i) => i.id === productId);
}

export async function toggleWishlist(product: any): Promise<boolean> {
  const key = await collectionKey(WISHLIST_KEY);
  const list = await readItems<WishlistItem>(key);
  const existingIndex = list.findIndex((i) => i.id === product.id);

  if (existingIndex > -1) {
    list.splice(existingIndex, 1);
    await AsyncStorage.setItem(key, JSON.stringify(list));
    notifyListeners();
    return false; // Removed
  } else {
    list.push({
      id: product.id,
      title: product.title || "Handcrafted Heritage Piece",
      price: Number(product.price) || 0,
      image_url: product.enhanced_image_url || product.image_url || undefined,
      category: product.category || "Handmade",
      artisan_name: product.artisan_name || "Verified Artisan",
      saved_at: new Date().toISOString()
    });
    await AsyncStorage.setItem(key, JSON.stringify(list));
    notifyListeners();
    return true; // Added
  }
}

export async function removeFromWishlist(productId: number): Promise<WishlistItem[]> {
  const key = await collectionKey(WISHLIST_KEY);
  const list = await readItems<WishlistItem>(key);
  const filtered = list.filter((i) => i.id !== productId);
  await AsyncStorage.setItem(key, JSON.stringify(filtered));
  notifyListeners();
  return filtered;
}

export async function clearWishlist(): Promise<void> {
  await AsyncStorage.removeItem(await collectionKey(WISHLIST_KEY));
  notifyListeners();
}
