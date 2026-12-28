export const GUEST_TOKEN = "guest_buyer_token";

export function isSignedIn(token: unknown): token is string {
  return typeof token === "string" && token.trim().length > 0 && token !== GUEST_TOKEN;
}

export function canOpenStudio(token: unknown, role: unknown): boolean {
  return isSignedIn(token) && typeof role === "string" &&
    ["ARTISAN", "ADMIN", "SELLER"].includes(role.toUpperCase());
}

export function buyerReturnPath(redirect: unknown) {
  return redirect === "/buyer-cart" ? "/buyer-cart" : "/buyer";
}

export function tokenForRequest(path: string, token: string | null) {
  if (!isSignedIn(token) || /^\/(?:studio|marketplace)\/auth\/(?:login|google|register)(?:\?|$)/.test(path)) {
    return null;
  }
  return token;
}

export function accountScope(session: { domain: string | null; token: string | null; user: { id?: unknown } | null }) {
  const id = session.user?.id;
  if (!isSignedIn(session.token) || !session.domain || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) {
    return null;
  }
  return session.domain + "_" + id;
}

export function isVoiceDocument(url: unknown): boolean {
  return url === "https://localhost/" || url === "https://localhost" || url === "about:blank";
}
