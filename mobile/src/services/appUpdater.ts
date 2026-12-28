import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASE_URL } from "../api";
import { DEFAULT_APK_RELEASE_URL, VERSION_METADATA_URL, parseRelease } from "./releasePolicy";

export const CURRENT_APP_VERSION = process.env.EXPO_PUBLIC_APP_VERSION || "1.0.0";
export const CURRENT_APP_VERSION_CODE = Number(process.env.EXPO_PUBLIC_APP_VERSION_CODE) || 1;
const DISMISSED_UPDATE_KEY = "artisan_ai_dismissed_update_code";

export type AppUpdateInfo = NonNullable<ReturnType<typeof parseRelease>>;
export interface CheckUpdateResult {
  hasUpdate: boolean;
  updateInfo: AppUpdateInfo | null;
  unavailable?: boolean;
}

async function readRelease(url: string): Promise<AppUpdateInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok ? parseRelease(await response.json()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForAppUpdate(silent = false): Promise<CheckUpdateResult> {
  const cached = await readRelease(`${BASE_URL}/api/app/version`);
  // A stale backend response must not hide a newer published Android build.
  const latest = cached && cached.version_code > CURRENT_APP_VERSION_CODE && silent
    ? cached : await readRelease(VERSION_METADATA_URL);
  const release = latest ?? cached;
  const unavailable = !release || release.version_code < CURRENT_APP_VERSION_CODE;
  const dismissed = silent ? Number(await AsyncStorage.getItem(DISMISSED_UPDATE_KEY).catch(() => null)) : 0;
  if (!release || release.version_code <= CURRENT_APP_VERSION_CODE || release.version_code === dismissed) {
    return { hasUpdate: false, updateInfo: null, unavailable };
  }
  return { hasUpdate: true, updateInfo: release };
}

export async function dismissUpdateForNow(versionCode: number): Promise<void> {
  await AsyncStorage.setItem(DISMISSED_UPDATE_KEY, String(versionCode)).catch(() => {});
}

// The update destination is part of this build and never comes from a response or deep link.
export async function openAppUpdate(): Promise<boolean> {
  try {
    await Linking.openURL(DEFAULT_APK_RELEASE_URL);
    return true;
  } catch {
    try {
      await WebBrowser.openBrowserAsync(DEFAULT_APK_RELEASE_URL);
      return true;
    } catch {
      return false;
    }
  }
}
