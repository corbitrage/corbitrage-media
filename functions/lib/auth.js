/**
 * Email magic link + Google sign-in (prototype, OFF unless env.AUTH_ENABLED === "true").
 * Shares the cb_sess session cookie with the WhatsApp OTP prototype. Identity = HMAC of the email; the email
 * itself is never put in the cookie. Never logs tokens or full emails. Stores no investor data.
 */
import { hmacHex, safeEqual } from "./otp.js";

export const LINK_TTL_S = 900;          // magic link valid 15 minutes, single use
export const LINKS_PER_EMAIL_HOUR = 3;
export const LINKS_PER_IP_HOUR = 10;
export const SESSION_DAYS = 7;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export function normalizeEmail(v) {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  return EMAIL_RE.test(e) ? e : null;
}
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
export const emailId = (env, email) => hmacHex(env.OTP_PEPPER, "email:" + email);

export async function issueSession(env, id) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = `${id}.${exp}`;
  const token = `${payload}.${await hmacHex(env.SESSION_SECRET, payload)}`;
  return `cb_sess=${token}; Max-Age=${SESSION_DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

async function bump(kv, key, limit, ttl) {
  const cur = parseInt((await kv.get(key)) || "0", 10);
  if (cur >= limit) return false;
  await kv.put(key, String(cur + 1), { expirationTtl: ttl });
  return true;
}

export async function sendLinkEmail(env, email, link, fetchFn = fetch) {
  if (env.AUTH_MAIL_MODE === "dry") return { ok: true, dry: true };
  const r = await fetchFn(env.MAIL_API_URL, {
    method: "POST",
    headers: { Authorization: env.MAIL_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: { address: env.MAIL_FROM, name: "Corbitrage" },
      to: [{ email_address: { address: email } }],
      subject: "Your Corbitrage sign-in link",
      htmlbody: `<p>Use this link to sign in to Corbitrage. It works once and expires in 15 minutes.</p><p><a href="${link}">Sign in</a></p><p>If you did not ask for this, ignore this email. Corbitrage will never ask for your PIN, OTP or password.</p>`,
    }),
  });
  return { ok: r.ok };
}

export async function requestLink(env, { email, consent, ip }, deps = {}) {
  if (env.AUTH_ENABLED !== "true") return { status: 503, body: { error: "Sign-in is not available yet." } };
  const e = normalizeEmail(email);
  if (!e) return { status: 422, body: { error: "Enter a valid email address." } };
  if (consent !== true) return { status: 422, body: { error: "Consent is required to send a sign-in link." } };
  const kv = env.AUTH_KV, hour = Math.floor(Date.now() / 3.6e6), id = await emailId(env, e);
  if (!(await bump(kv, `rl:e:${id}:${hour}`, LINKS_PER_EMAIL_HOUR, 3700)) ||
      !(await bump(kv, `rl:ie:${await hmacHex(env.OTP_PEPPER, "ip:" + ip)}:${hour}`, LINKS_PER_IP_HOUR, 3700))) {
    return { status: 429, body: { error: "Too many attempts. Please try again later." } };
  }
  const raw = new Uint8Array(32); crypto.getRandomValues(raw);
  const token = b64u(raw);
  const th = await hmacHex(env.OTP_PEPPER, "ml:" + token);
  await kv.put(`ml:${th}`, JSON.stringify({ id }), { expirationTtl: LINK_TTL_S });
  const link = `${env.SITE_ORIGIN || "https://corbitrage.com"}/login.html?token=${token}`;
  const sent = await sendLinkEmail(env, e, link, deps.fetch);
  if (!sent.ok) { await kv.delete(`ml:${th}`); return { status: 502, body: { error: "Could not send the link. Please try again." } }; }
  // Same answer whether or not the address is known: nothing is revealed about accounts.
  return { status: 200, body: { ok: true, ttl: LINK_TTL_S, dryRun: Boolean(sent.dry) } };
}

export async function verifyLink(env, { token }) {
  if (env.AUTH_ENABLED !== "true") return { status: 503, body: { error: "Sign-in is not available yet." } };
  if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return { status: 422, body: { error: "Invalid link." } };
  const key = `ml:${await hmacHex(env.OTP_PEPPER, "ml:" + token)}`;
  const rec = JSON.parse((await env.AUTH_KV.get(key)) || "null");
  if (!rec) return { status: 401, body: { error: "This link has expired or was already used." } };
  await env.AUTH_KV.delete(key);
  return { status: 200, body: { ok: true }, cookie: await issueSession(env, rec.id) };
}

const GOOGLE_ISS = ["https://accounts.google.com", "accounts.google.com"];
export async function verifyGoogle(env, { credential }, deps = {}) {
  if (env.AUTH_ENABLED !== "true" || !env.GOOGLE_CLIENT_ID) return { status: 503, body: { error: "Google sign-in is not available yet." } };
  if (typeof credential !== "string" || credential.length > 4000 || credential.split(".").length !== 3) return { status: 422, body: { error: "Invalid sign-in." } };
  const [h, p, s] = credential.split(".");
  try {
    const header = JSON.parse(new TextDecoder().decode(b64uToBytes(h)));
    if (header.alg !== "RS256") throw new Error("alg");
    const certs = await (await (deps.fetch || fetch)("https://www.googleapis.com/oauth2/v3/certs")).json();
    const jwk = (certs.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) throw new Error("kid");
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uToBytes(s), new TextEncoder().encode(`${h}.${p}`));
    if (!ok) throw new Error("sig");
    const c = JSON.parse(new TextDecoder().decode(b64uToBytes(p)));
    const now = Date.now() / 1000;
    if (!GOOGLE_ISS.includes(c.iss) || c.aud !== env.GOOGLE_CLIENT_ID || c.exp < now || c.email_verified !== true) throw new Error("claims");
    const e = normalizeEmail(c.email);
    if (!e) throw new Error("email");
    return { status: 200, body: { ok: true }, cookie: await issueSession(env, await emailId(env, e)) };
  } catch {
    return { status: 401, body: { error: "Google sign-in could not be verified." } };
  }
}
