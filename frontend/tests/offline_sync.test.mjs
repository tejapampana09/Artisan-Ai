import test from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => store.get(key) || null,
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
}

import { 
  executeBatchSync, setStoredUser, clearUserOfflineCache,
  getSavedProductIds, 
  saveProductId, 
  removeSavedProductId, 
  getOfflineQueue, 
  addToOfflineQueue, 
  removeFromOfflineQueue 
} from '../src/services/offlineSync.js';

test('Wishlist offline saved product IDs work as expected', () => {
  const userId = 999;
  let saved = getSavedProductIds(userId);
  assert.deepEqual(saved, []);

  // Add product ID 42
  saveProductId(userId, 42);
  saved = getSavedProductIds(userId);
  assert.ok(saved.includes(42));

  // Remove product ID 42
  removeSavedProductId(userId, 42);
  saved = getSavedProductIds(userId);
  assert.ok(!saved.includes(42));
});

test('Offline queue operations enqueue and dequeue correctly', () => {
  const item = addToOfflineQueue('CREATE_PRODUCT', { title: 'Test Craft', price: 500 });
  assert.ok(item.client_temp_id);

  let queue = getOfflineQueue();
  assert.ok(queue.some(q => q.client_temp_id === item.client_temp_id));

  removeFromOfflineQueue(item.client_temp_id);
  queue = getOfflineQueue();
  assert.ok(!queue.some(q => q.client_temp_id === item.client_temp_id));
});

test('sync respects zero stock and only removes the initiating seller’s submitted drafts', async () => {
  const originalFetch = globalThis.fetch;
  setStoredUser({id: 501}, 'STUDIO');
  const draft = { client_temp_id: 'same-id', type: 'CREATE_PRODUCT',
    payload: { title: 'Handmade bowl', stock: 0, min_margin_pct: 0 } };
  addToOfflineQueue(draft);
  addToOfflineQueue(draft, 502);
  let submitted;
  globalThis.fetch = async (_, options) => {
    submitted = JSON.parse(options.body).products[0];
    setStoredUser({id: 502}, 'STUDIO');
    return Response.json({products_synced: [{client_temp_id: 'same-id', status:'DRAFT', server_id: 7}]});
  };
  try {
    await executeBatchSync();
    assert.equal(submitted.stock, 0);
    assert.equal(submitted.min_margin_pct, 0);
    assert.equal(submitted.status, 'DRAFT');
    assert.equal(getOfflineQueue(501).length, 0);
    assert.equal(getOfflineQueue(502).length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    clearUserOfflineCache();
    localStorage.clear();
  }
});
