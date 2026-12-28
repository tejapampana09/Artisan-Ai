import { clearReceipt } from "./checkoutReceipt";
import { accountScope, canOpenStudio, isSignedIn } from "./sessionPolicy";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const STUDIO_TOKEN_KEY = "artisan_ai_studio_token";
const MARKETPLACE_TOKEN_KEY = "artisan_ai_marketplace_token";
const ACTIVE_DOMAIN_KEY = "artisan_ai_active_domain";
const STUDIO_USER_KEY = "artisan_ai_studio_user";
const MARKETPLACE_USER_KEY = "artisan_ai_marketplace_user";

export type AuthDomain = "STUDIO" | "MARKETPLACE";

export interface UserSession {
  token: string | null;
  domain: AuthDomain | null;
  user: any | null;
}

const keys = {
  STUDIO: { token: STUDIO_TOKEN_KEY, user: STUDIO_USER_KEY },
  MARKETPLACE: { token: MARKETPLACE_TOKEN_KEY, user: MARKETPLACE_USER_KEY }
};
const expiryListeners = new Set<(domain: AuthDomain) => void>();
export function onSessionExpired(listener: (domain: AuthDomain) => void) {
  expiryListeners.add(listener);
  return () => { expiryListeners.delete(listener); };
}

// Serialize login/logout with late 401s. Readers only observe completed writes.
let pending: Promise<void> = Promise.resolve();
function changeSession(write: () => Promise<void>): Promise<void> {
  const next = pending.then(write);
  pending = next.catch(() => {});
  return next;
}

async function activeDomain(): Promise<AuthDomain> {
  return (await AsyncStorage.getItem(ACTIVE_DOMAIN_KEY)) === "STUDIO" ? "STUDIO" : "MARKETPLACE";
}

async function removeDomain(domain: AuthDomain) {
  await SecureStore.deleteItemAsync(keys[domain].token);
  await AsyncStorage.removeItem(keys[domain].user);
}

async function stopNotifications() {
  clearReceipt();
  const { stopNativeForegroundService } = require("./nativeForegroundService");
  await stopNativeForegroundService();
  const { resetNotificationHistory } = require("./notifications");
  resetNotificationHistory();
}

export function saveSession(token: string, domain: AuthDomain, user: unknown): Promise<void> {
  return changeSession(async () => {
    if (!token || (domain === "STUDIO" && !canOpenStudio(token, (user as any)?.role))) {
      throw new Error("Sign in with an active artisan account.");
    }
    await stopNotifications();
    await removeDomain(domain === "STUDIO" ? "MARKETPLACE" : "STUDIO");
    await removeDomain(domain);
    await AsyncStorage.setItem(keys[domain].user, JSON.stringify(user ?? null));
    await AsyncStorage.setItem(ACTIVE_DOMAIN_KEY, domain);
    await SecureStore.setItemAsync(keys[domain].token, token);
    if (domain === "MARKETPLACE" && isSignedIn(token)) {
      const scope = accountScope({ domain, token, user: user as { id?: unknown } });
      if (scope) await require("./buyerCollections").moveGuestSelections(scope).catch(() => {});
    }
    if (isSignedIn(token)) {
      require("./notifications").syncPushTokenWithBackend(domain).catch(() => {});
      require("./nativeForegroundService").startNativeForegroundService(domain).catch(() => {});
    }
  });
}

export async function getSession(requestedDomain?: AuthDomain): Promise<UserSession> {
  // If a login starts between native storage reads, discard that snapshot.
  while (true) {
    const version = pending;
    await version;
    const session = await readSession(requestedDomain);
    if (version === pending) return session;
  }
}

async function readSession(requestedDomain?: AuthDomain): Promise<UserSession> {
  const domain = requestedDomain || await activeDomain();
  const token = await SecureStore.getItemAsync(keys[domain].token);
  const raw = token && await AsyncStorage.getItem(keys[domain].user);
  let user = null;
  try { user = raw ? JSON.parse(raw) : null; } catch { /* Invalid local profiles never grant Studio access. */ }
  return { domain, token, user };
}

// Profile edits are limited to the same signed-in artisan. They must not
// change the authentication role or revive a session that has ended.
export function saveStudioProfile(token: string, updated: { id: number; name: string; craft?: string; location?: string }) {
  return changeSession(async () => {
    const session = await readSession("STUDIO");
    if (session.token !== token || !canOpenStudio(token, session.user?.role) ||
        !updated?.id || updated.id !== session.user?.id || await activeDomain() !== "STUDIO") {
      throw new Error("Your account changed. Reopen your studio.");
    }
    const profile = {
      ...session.user,
      name: updated.name,
      craft: updated.craft,
      location: updated.location,
    };
    await AsyncStorage.setItem(STUDIO_USER_KEY, JSON.stringify(profile));
  });
}

export async function setActiveDomain(domain: AuthDomain): Promise<void> {
  return changeSession(() => AsyncStorage.setItem(ACTIVE_DOMAIN_KEY, domain));
}

async function clear(domain?: AuthDomain) {
  const active = await activeDomain();
  if (!domain || active === domain) await stopNotifications();
  if (!domain || domain === "STUDIO") await removeDomain("STUDIO");
  if (!domain || domain === "MARKETPLACE") await removeDomain("MARKETPLACE");
  if (domain && active !== domain) return;
  await AsyncStorage.removeItem(ACTIVE_DOMAIN_KEY);
  if (active === "MARKETPLACE") {
    try {
      const { GoogleSignin } = require("@react-native-google-signin/google-signin");
      await GoogleSignin.signOut().catch(() => {});
    } catch { /* Not available in Expo Go. */ }
  }
}

export function clearSession(domain?: AuthDomain): Promise<void> {
  return changeSession(() => clear(domain));
}

export function expireSession(domain: AuthDomain, rejectedToken: string): Promise<void> {
  return changeSession(async () => {
    if (!isSignedIn(rejectedToken) || await activeDomain() !== domain) return;
    if (await SecureStore.getItemAsync(keys[domain].token) !== rejectedToken) return;
    await clear(domain);
    for (const notify of expiryListeners) notify(domain);
  });
}

export async function enforceRoleBoundary(
  targetRole: "seller" | "buyer",
  routerInstance: any
): Promise<boolean> {
  try {
    const opposite = targetRole === "seller" ? "MARKETPLACE" : "STUDIO";
    if ((await getSession(opposite)).token) await clearSession(opposite);
    if (targetRole === "buyer") return true;
    const studio = await getSession("STUDIO");
    if (canOpenStudio(studio.token, studio.user?.role)) return true;
    if (studio.token) await clearSession("STUDIO");
  } catch {
    if (targetRole === "buyer") return true;
  }
  routerInstance.replace({ pathname: "/login", params: { role: "seller" } });
  return false;
}

const USER_PROFILE_PHOTO_KEY = "artisan_ai_user_profile_photo";

export async function getUserProfilePhoto(): Promise<string | null> {
  try {
    const scope = accountScope(await getSession());
    return scope ? await AsyncStorage.getItem(USER_PROFILE_PHOTO_KEY + scope) : null;
  } catch {
    return null;
  }
}

export async function setUserProfilePhoto(uri: string | null): Promise<void> {
  try {
    const scope = accountScope(await getSession());
    if (!scope) return;
    if (uri) {
      await AsyncStorage.setItem(USER_PROFILE_PHOTO_KEY + scope, uri);
    } else {
      await AsyncStorage.removeItem(USER_PROFILE_PHOTO_KEY + scope);
    }
  } catch {}
}
