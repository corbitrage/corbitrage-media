/**
 * Passwordless email authentication primitives for Cloudflare Workers.
 * Source-only: routes stay disabled until staging persistence and email delivery exist.
 */
const encoder = new TextEncoder();

export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || email.length < 3) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function randomToken(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.getRandomValues) throw new Error("Secure randomness unavailable");
  return toBase64Url(cryptoImpl.getRandomValues(new Uint8Array(32)));
}

export async function sha256Hex(value, cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl?.subtle) throw new Error("Secure hashing unavailable");
  const digest = await cryptoImpl.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function magicLinkExpiry(now = Date.now()) {
  return new Date(now + 10 * 60 * 1000).toISOString();
}

export function isUnexpired(expiresAt, now = Date.now()) {
  const expiry = Date.parse(expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

export function sessionCookie(token, maxAgeSeconds = 60 * 60 * 24 * 30) {
  return [
    "__Host-corbitrage_session=" + token,
    "Path=/", "Secure", "HttpOnly", "SameSite=Lax",
    "Max-Age=" + Math.max(0, Math.floor(maxAgeSeconds)),
  ].join("; ");
}

export function clearSessionCookie() {
  return "__Host-corbitrage_session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0";
}

export function sameOriginRequest(request, allowedOrigins) {
  const origin = request.headers.get("Origin");
  if (!origin || !Array.isArray(allowedOrigins)) return false;
  try {
    const parsed = new URL(origin);
    return parsed.origin === origin && allowedOrigins.includes(parsed.origin)
      && parsed.origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function genericAcceptedResponse() {
  return {
    ok: true,
    message: "If this address can receive sign-in links, an email will arrive shortly.",
  };
}
