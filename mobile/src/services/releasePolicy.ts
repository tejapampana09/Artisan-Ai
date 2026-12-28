const release = "https://github.com/tejapampana09/Artisan-Ai/releases/download/latest";
export const DEFAULT_APK_RELEASE_URL = release + "/ArtisanAI-Release.apk";
export const VERSION_METADATA_URL = release + "/version.json";

export function parseRelease(raw: unknown) {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const code = data.version_code;
  if (typeof code !== "number" || !Number.isSafeInteger(code) || code < 1 ||
      typeof data.version !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,9}$/.test(data.version) ||
      (data.release_url !== undefined && data.release_url !== DEFAULT_APK_RELEASE_URL)) return null;
  const note = (s: unknown) => typeof s === "string" ? s.trim().slice(0, 480) : undefined;
  return {
    version: data.version, version_code: code, release_url: DEFAULT_APK_RELEASE_URL,
    release_notes: note(data.release_notes), release_notes_te: note(data.release_notes_te),
    release_notes_hi: note(data.release_notes_hi)
  };
}
