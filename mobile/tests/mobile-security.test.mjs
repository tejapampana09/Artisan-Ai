import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { GUEST_TOKEN, isSignedIn, canOpenStudio, tokenForRequest, buyerReturnPath, isVoiceDocument, accountScope } from '../src/sessionPolicy.ts';
import { DEFAULT_APK_RELEASE_URL, parseRelease } from '../src/services/releasePolicy.ts';
import * as policy from '../src/sessionPolicy.ts';
import * as receipt from '../src/checkoutReceipt.ts';

test('only signed-in artisans can enter the studio', () => {
  for (const token of [null, undefined, '', ' ', GUEST_TOKEN]) {
    assert.equal(isSignedIn(token), false);
    assert.equal(canOpenStudio(token, 'ARTISAN'), false);
  }
  for (const role of [null, 'BUYER', '', 'OTHER']) assert.equal(canOpenStudio('signed-in', role), false);
  assert.equal(canOpenStudio('signed-in', 'ARTISAN'), true);
  assert.equal(canOpenStudio('signed-in', 'ADMIN'), true);
});

test('public sign-in endpoints and guest browsing omit authorization', () => {
  for (const path of ['/studio/auth/login', '/marketplace/auth/google', '/marketplace/auth/register']) {
    assert.equal(tokenForRequest(path, 'old-session'), null);
  }
  assert.equal(tokenForRequest('/marketplace/products', GUEST_TOKEN), null);
  assert.equal(tokenForRequest('/studio/auth/me', 'new-session'), 'new-session');
});

test('login destinations and voice documents are limited to their intended routes', () => {
  assert.equal(buyerReturnPath('/buyer-cart'), '/buyer-cart');
  for (const path of ['https://example.org', '/seller', '/order-confirmation', ['/buyer-cart']]) {
    assert.equal(buyerReturnPath(path), '/buyer');
  }
  assert.ok(isVoiceDocument('https://localhost/'));
  assert.ok(isVoiceDocument('about:blank'));
  for (const uri of ['https://localhost.example.org/', 'file:///tmp', 'https://localhost/page', 'http://localhost/']) {
    assert.equal(isVoiceDocument(uri), false);
  }
});

test('update metadata cannot replace the official APK location', () => {
  const release = { version: '1.0.31', version_code: 31, release_notes: 'x'.repeat(900) };
  const result = parseRelease(release);
  assert.equal(result.release_url, DEFAULT_APK_RELEASE_URL);
  assert.equal(result.release_notes.length, 480);
  assert.deepEqual(parseRelease({ ...release, release_url: DEFAULT_APK_RELEASE_URL }), result);
  for (const invalid of [{version: 'beta'}, {version_code: -1}, {version_code: 3.5},
    {release_url: 'https://example.org/update.apk'}, {release_url: DEFAULT_APK_RELEASE_URL + '?redirect=other'}]) {
    assert.equal(parseRelease({...release, ...invalid}), null);
  }
});

test('the same numeric ID in two domains is not the same account', () => {
  const s = { token: 'session', user: {id: 42}, domain: 'STUDIO' };
  assert.notEqual(accountScope(s), accountScope({...s, domain: 'MARKETPLACE'}));
  assert.equal(accountScope({...s, token: GUEST_TOKEN}), null);
  assert.equal(accountScope({...s, user: null}), null);
});

// Run the app's store and queue logic against in-memory native storage adapters.
function fixture() {
  const plain = new Map(), secure = new Map(), batches = [];
  function kv(map) {
    return {
      getItem: async key => map.get(key) ?? null,
      setItem: async (key, value) => { map.set(key, value); },
      removeItem: async key => { map.delete(key); }
    };
  }
  const secrets = kv(secure);
  const deps = {
    './sessionPolicy': policy, './checkoutReceipt': receipt,
    '@react-native-async-storage/async-storage': { default: kv(plain) },
    'expo-secure-store': {
      getItemAsync: secrets.getItem, setItemAsync: secrets.setItem, deleteItemAsync: secrets.removeItem
    },
    './notifications': { resetNotificationHistory() {}, async syncPushTokenWithBackend() {} },
    './nativeForegroundService': { async stopNativeForegroundService() {}, async startNativeForegroundService() {} },
    './api': {api: { async batchSync(items, token) { batches.push({items, token}); return {status:'success'}; } }}
  };
  for (const name of ['storage', 'buyerCollections', 'cart', 'wishlist', 'address', 'offlineQueue']) {
    const file = readFileSync(new URL('../src/' + name + '.ts', import.meta.url), 'utf8');
    const result = ts.transpileModule(file, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const mod = deps['./' + name] = {};
    Function('require', 'exports', result.outputText)(id => deps[id], mod);
  }
  return { store: deps['./storage'], cart: deps['./cart'], wishlist: deps['./wishlist'], address: deps['./address'],
    offline: deps['./offlineQueue'], plain, secure, batches };
}

test('late 401 cannot remove a later login and expiry fires only once', async () => {
  const {store, secure, plain} = fixture();
  const events = [];
  store.onSessionExpired(d => events.push(d));
  const domain = 'MARKETPLACE';
  await store.saveSession('first-token', domain, {id: 1});
  await Promise.all([store.saveSession('second-token', domain, {id: 2}), store.expireSession(domain, 'first-token')]);
  assert.equal((await store.getSession()).token, 'second-token');
  assert.equal([...plain.values()].some(value => value.includes('second-token')), false);
  assert.equal(events.length, 0);
  receipt.rememberReceipt(['23'], 114.25);
  await Promise.all([store.expireSession(domain, 'second-token'), store.expireSession(domain, 'second-token')]);
  assert.deepEqual(events, [domain]);
  assert.equal(secure.size, 0);
  assert.equal(receipt.currentReceipt(), null);
});

test('guest items follow sign-in, private addresses and buyer lists stay with their owners', async () => {
  const {store, cart, wishlist, address} = fixture();
  await cart.addToCart({id: 24});
  await store.saveSession('one', 'MARKETPLACE', {id: 1});
  await wishlist.toggleWishlist({id: 27});
  await address.setDeliveryLine('Test address');
  await store.setUserProfilePhoto('local-image');
  assert.equal(await cart.getCartCount(), 1);
  await store.clearSession();
  assert.equal(await cart.getCartCount(), 0);
  await store.saveSession('two', 'MARKETPLACE', {id: 2});
  assert.equal(await cart.getCartCount(), 0);
  assert.equal(await wishlist.isWishlisted(27), false);
  assert.equal(await address.savedDeliveryLine(), null);
  assert.equal(await store.getUserProfilePhoto(), null);
  await store.saveSession('one-again', 'MARKETPLACE', {id: 1});
  assert.equal(await cart.getCartCount(), 1);
  assert.equal(await wishlist.isWishlisted(27), true);
  assert.equal(await address.savedDeliveryLine(), 'Test address');
  assert.equal(await store.getUserProfilePhoto(), 'local-image');
});

test('an offline listing stays with the artisan who created it', async () => {
  const {store, offline, batches} = fixture();
  await store.saveSession('one', 'STUDIO', {id: 1, role: 'ARTISAN'});
  await offline.queueOfflineProduct({title:'Test craft'});
  await store.saveSession('two', 'STUDIO', {id: 2, role: 'ARTISAN'});
  assert.equal(await offline.getQueueCount(), 0);
  await offline.processBatchSync();
  assert.equal(batches.length, 0);
  await store.saveSession('again', 'STUDIO', {id: 1, role: 'ARTISAN'});
  assert.equal(await offline.getQueueCount(), 1);
  await offline.processBatchSync();
  assert.equal(batches[0].token, 'again');
  assert.equal(batches[0].items.products[0].title, 'Test craft');
  assert.equal(await offline.getQueueCount(), 0);
});

test('profile edits cannot grant a new role, switch identities or recreate a closed session', async () => {
  const {store} = fixture();
  const user = {id: 12, name: 'Initial', role: 'ARTISAN'};
  await store.saveSession('active', 'STUDIO', user);
  await store.saveStudioProfile('active', {...user, name: 'New', craft: 'Pottery', role: 'ADMIN'});
  const after = await store.getSession();
  assert.equal(after.user.name, 'New');
  assert.equal(after.user.role, 'ARTISAN');
  await assert.rejects(store.saveStudioProfile('active', {...user, id: 2}));
  await store.saveSession('changed', 'STUDIO', user);
  await assert.rejects(store.saveStudioProfile('active', user));
  await store.clearSession();
  await assert.rejects(store.saveStudioProfile('changed', user));
  assert.equal((await store.getSession('STUDIO')).token, null);
});
