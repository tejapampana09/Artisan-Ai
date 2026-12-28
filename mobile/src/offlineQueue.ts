import { getSession } from "./storage";
import { accountScope, canOpenStudio } from "./sessionPolicy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./api";

const QUEUED_PRODUCTS_KEY = "artisan_offline_queued_products";
const QUEUED_DECISIONS_KEY = "artisan_offline_queued_decisions";
const LAST_SYNC_KEY = "artisan_offline_last_synced_at";

export type SyncState = "ONLINE" | "OFFLINE" | "SYNCING" | "SYNCED" | "FAILED";

export interface QueuedProduct {
  client_temp_id: string;
  client_operation_id: string;
  title: string;
  description?: string;
  craft_story?: string;
  category: string;
  materials?: string;
  price: number;
  stock: number;
  image_url?: string;
  enhanced_image_url?: string;
  material_cost: number;
  labour_cost: number;
  packaging_cost: number;
  other_cost: number;
  min_margin_pct: number;
  created_at_client: string;
}

export interface QueuedDecision {
  product_id: number;
  client_operation_id: string;
  decision: "ACCEPT" | "REJECT";
  recommended_price: number;
  previous_price: number;
  demand_factor: number;
  market_adjustment: number;
  reasoning_summary?: string;
  created_at_client: string;
}

let syncListeners: ((state: SyncState, queueCount: number) => void)[] = [];
let currentSyncState: SyncState = "ONLINE";

export function subscribeSyncState(
  listener: (state: SyncState, queueCount: number) => void
) {
  syncListeners.push(listener);
  return () => {
    syncListeners = syncListeners.filter((l) => l !== listener);
  };
}

async function notifySyncChange() {
  const count = await getQueueCount();
  syncListeners.forEach((l) => l(currentSyncState, count));
}

async function studioQueue() {
  const session = await getSession("STUDIO");
  const scope = accountScope(session);
  if (!scope || !session.token || !canOpenStudio(session.token, session.user?.role)) return null;
  return { products: QUEUED_PRODUCTS_KEY + "_" + scope, decisions: QUEUED_DECISIONS_KEY + "_" + scope,
    lastSync: LAST_SYNC_KEY + "_" + scope, token: session.token };
}

async function readQueue<T>(key: string): Promise<T[]> {
  const raw = await AsyncStorage.getItem(key);
  const list = raw ? JSON.parse(raw) : [];
  if (!Array.isArray(list)) throw new Error("Could not read pending changes.");
  return list;
}

export async function getQueuedProducts() {
  const queue = await studioQueue();
  return queue ? readQueue<QueuedProduct>(queue.products) : [];
}

export async function getQueuedDecisions() {
  const queue = await studioQueue();
  return queue ? readQueue<QueuedDecision>(queue.decisions) : [];
}

export async function getQueueCount(): Promise<number> {
  const [products, decisions] = await Promise.all([getQueuedProducts(), getQueuedDecisions()]);
  return products.length + decisions.length;
}

export async function queueOfflineProduct(
  product: Omit<QueuedProduct, "client_temp_id" | "client_operation_id" | "created_at_client">
): Promise<QueuedProduct> {
  const queue = await studioQueue();
  if (!queue) throw new Error("Sign in to your studio to save offline.");
  const list = await readQueue<QueuedProduct>(queue.products);
  const timestamp = new Date().toISOString();
  const newItem: QueuedProduct = {
    ...product,
    client_temp_id: `temp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    client_operation_id: `op_prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    created_at_client: timestamp
  };

  list.push(newItem);
  await AsyncStorage.setItem(queue.products, JSON.stringify(list));
  await notifySyncChange();
  return newItem;
}

export async function queueOfflineDecision(
  decision: Omit<QueuedDecision, "client_operation_id" | "created_at_client">
): Promise<QueuedDecision> {
  const queue = await studioQueue();
  if (!queue) throw new Error("Sign in to your studio to save offline.");
  const list = await readQueue<QueuedDecision>(queue.decisions);
  const timestamp = new Date().toISOString();
  const newItem: QueuedDecision = {
    ...decision,
    client_operation_id: `op_dec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    created_at_client: timestamp
  };

  list.push(newItem);
  await AsyncStorage.setItem(queue.decisions, JSON.stringify(list));
  await notifySyncChange();
  return newItem;
}

export async function processBatchSync(): Promise<{
  success: boolean;
  syncedCount: number;
  message: string;
}> {
  const queue = await studioQueue();
  if (!queue) return { success: false, syncedCount: 0, message: "Sign in to your studio to sync." };
  const [prods, decs] = await Promise.all([
    readQueue<QueuedProduct>(queue.products), readQueue<QueuedDecision>(queue.decisions)
  ]);

  if (prods.length === 0 && decs.length === 0) {
    currentSyncState = "SYNCED";
    await notifySyncChange();
    return { success: true, syncedCount: 0, message: "Queue is clean. Everything up to date." };
  }

  currentSyncState = "SYNCING";
  await notifySyncChange();

  try {
    const res = await api.batchSync({
      products: prods,
      price_decisions: decs
    }, queue.token);

    // The API contract uses lowercase `success`; normalizing also keeps this
    // client compatible if another deployment returns uppercase values.
    if (res && String(res.status).toUpperCase() === "SUCCESS") {
      const itemResults = [
        ...(Array.isArray(res.products_synced) ? res.products_synced : []),
        ...(Array.isArray(res.price_decisions_synced) ? res.price_decisions_synced : [])
      ];
      const hasUnresolvedItem = itemResults.some((item: any) => {
        const status = String(item?.status || "").toUpperCase();
        return status.startsWith("FAILED") || status === "REJECTED_UNAUTHORIZED" || status === "SKIPPED_NOT_FOUND";
      });

      if (hasUnresolvedItem) {
        currentSyncState = "FAILED";
        await notifySyncChange();
        return {
          success: false,
          syncedCount: 0,
          message: "Some offline items need attention and were kept on this device."
        };
      }

      // Keep new items added while this request was in flight.
      const ids = new Set([...prods, ...decs].map(item => item.client_operation_id));
      for (const key of [queue.products, queue.decisions]) {
        const current = await readQueue<QueuedProduct | QueuedDecision>(key);
        const remaining = current.filter(item => !ids.has(item.client_operation_id));
        await AsyncStorage.setItem(key, JSON.stringify(remaining));
      }
      await AsyncStorage.setItem(queue.lastSync, new Date().toISOString());
      currentSyncState = "SYNCED";
      await notifySyncChange();
      return {
        success: true,
        syncedCount: (res.products_synced?.length || 0) + (res.price_decisions_synced?.length || 0),
        message: `Successfully synchronized ${res.total_items_synced || (prods.length + decs.length)} items.`
      };
    } else {
      currentSyncState = "FAILED";
      await notifySyncChange();
      return { success: false, syncedCount: 0, message: "Sync batch was not confirmed by server." };
    }
  } catch (err: any) {
    currentSyncState = "FAILED";
    await notifySyncChange();
    return {
      success: false,
      syncedCount: 0,
      message: err?.detail || err?.message || "Failed to reach sync server."
    };
  }
}

export const syncOfflineQueue = processBatchSync;

