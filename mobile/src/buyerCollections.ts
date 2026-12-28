import AsyncStorage from "@react-native-async-storage/async-storage";
import { accountScope } from "./sessionPolicy";
import { getSession } from "./storage";

export const CART_KEY = "artisan_mobile_cart_items";
export const WISHLIST_KEY = "artisan_mobile_wishlist_items";
export const RECENTLY_VIEWED_KEY = "artisan_mobile_recently_viewed_crafts";

export async function collectionKey(name: string) {
  const scope = accountScope(await getSession("MARKETPLACE"));
  return name + "_" + (scope || "guest");
}

export async function readItems<T>(key: string): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  const items = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(items)) throw new Error("Could not read saved items.");
  return items;
}

// Preserve the selection that prompted a guest to sign in, without mixing
// two buyers' lists. Never infer ownership of unscoped legacy records.
export async function moveGuestSelections(scope: string) {
  for (const name of [CART_KEY, WISHLIST_KEY, RECENTLY_VIEWED_KEY]) {
    const guestKey = name + "_guest";
    const destination = name + "_" + scope;
    const items = await readItems<{ id: number }>(guestKey);
    if (!items.length) continue;
    const saved = await readItems<{ id: number }>(destination);
    const ids = new Set(items.map(item => item.id));
    const merged = items.concat(saved.filter(item => !ids.has(item.id)));
    await AsyncStorage.setItem(destination, JSON.stringify(name === RECENTLY_VIEWED_KEY ? merged.slice(0, 12) : merged));
    await AsyncStorage.removeItem(guestKey);
  }
}
