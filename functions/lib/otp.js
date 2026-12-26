/**
 * WhatsApp OTP core (prototype). Pure functions + injectable KV/fetch so it can be tested offline.
 * Never logs an OTP or a full phone number. Disabled unless env.OTP_ENABLED === "true".
 */
export const OTP_TTL_S = 300;        // code valid 5 minutes
export const MAX_TRIES = 5;          // wrong guesses per code
export const REQ_PER_PHONE_HOUR = 3; // codes per number per hour
export const REQ_PER_IP_HOUR = 10;
export const SESSION_DAYS = 7;
const PHONE_RE = /^[6-9]\d{9}$/;

export function normalizePhone(v) {
  if (typeof v !== "string") return null;
  let p = v.replace(/[\s-]/g, "");
  p = p.replace(/^\+?91/, "");
  return PHONE_RE.test(p) ? p : null;
}

const enc = new TextEncoder();
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
export async function hmacHex(secret, msg) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function newOtp() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(n[0] % 1000000).padStart(6, "0");
}
export const phoneId = (env, phone) => hmacHex(env.OTP_PEPPER, "id:" + phone);

async function bump(kv, key, limit, ttl) {
  const cur = parseInt((await kv.get(key)) || "0", 10);
  if (cur >= limit) return false;
  await kv.put(key, String(cur + 1), { expirationTtl: ttl });
  return true;
}

export async function sendWhatsApp(env, phone, otp, fetchFn = fetch) {
  if (env.OTP_MODE === "dry") return { ok: true, dry: true };
  const url = `https://graph.facebook.com/v21.0/${env.WA_PHONE_ID}/messages`;
  const body = {
    messaging_product: "whatsapp",
    to: "91" + phone,
    type: "template",
    template: {
      name: env.WA_TEMPLATE,
      language: { code: env.WA_LANG || "en" },
      components: [
        { type: "body", parameters: [{ type: "text", text: otp }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: otp }] },
      ],
    },
  };
  const r = await fetchFn(url, { method: "POST", headers: { Authorization: `Bearer ${env.WA_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok };
}

export async function requestOtp(env, { phone, consent, ip }, deps = {}) {
  if (env.OTP_ENABLED !== "true") return { status: 503, body: { error: "Login is not available yet." } };
  const p = normalizePhone(phone);
  if (!p) return { status: 422, body: { error: "Enter a valid 10-digit Indian mobile number." } };
  if (consent !== true) return { status: 422, body: { error: "Consent is required to send a WhatsApp code." } };
  const kv = env.OTP_KV;
  const id = await phoneId(env, p);
  const hour = Math.floor(Date.now() / 3.6e6);
  if (!(await bump(kv, `rl:p:${id}:${hour}`, REQ_PER_PHONE_HOUR, 3700)) ||
      !(await bump(kv, `rl:i:${await hmacHex(env.OTP_PEPPER, "ip:" + ip)}:${hour}`, REQ_PER_IP_HOUR, 3700))) {
    return { status: 429, body: { error: "Too many attempts. Please try again later." } };
  }
  const otp = newOtp();
  await kv.put(`otp:${id}`, JSON.stringify({ h: await hmacHex(env.OTP_PEPPER, `otp:${p}:${otp}`), t: 0 }), { expirationTtl: OTP_TTL_S });
  const sent = await sendWhatsApp(env, p, otp, deps.fetch);
  if (!sent.ok) { await kv.delete(`otp:${id}`); return { status: 502, body: { error: "Could not send the code. Please try again." } }; }
  return { status: 200, body: { ok: true, ttl: OTP_TTL_S, dryRun: Boolean(sent.dry) } };
}

export async function verifyOtp(env, { phone, code }) {
  if (env.OTP_ENABLED !== "true") return { status: 503, body: { error: "Login is not available yet." } };
  const p = normalizePhone(phone);
  if (!p || typeof code !== "string" || !/^\d{6}$/.test(code)) return { status: 422, body: { error: "Enter the 6-digit code." } };
  const kv = env.OTP_KV, id = await phoneId(env, p), key = `otp:${id}`;
  const rec = JSON.parse((await kv.get(key)) || "null");
  if (!rec) return { status: 401, body: { error: "Code expired. Request a new one." } };
  if (rec.t >= MAX_TRIES) { await kv.delete(key); return { status: 429, body: { error: "Too many wrong codes. Request a new one." } }; }
  const ok = safeEqual(rec.h, await hmacHex(env.OTP_PEPPER, `otp:${p}:${code}`));
  if (!ok) { rec.t += 1; await kv.put(key, JSON.stringify(rec), { expirationTtl: OTP_TTL_S }); return { status: 401, body: { error: "Incorrect code." } }; }
  await kv.delete(key);
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const payload = `${id}.${exp}`;
  const token = `${payload}.${await hmacHex(env.SESSION_SECRET, payload)}`;
  return { status: 200, body: { ok: true }, cookie: `cb_sess=${token}; Max-Age=${SESSION_DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax` };
}

export async function readSession(env, cookieHeader) {
  const m = /(?:^|;\s*)cb_sess=([^;]+)/.exec(cookieHeader || "");
  if (!m) return null;
  const [id, exp, sig] = m[1].split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now() / 1000) return null;
  return safeEqual(sig, await hmacHex(env.SESSION_SECRET, `${id}.${exp}`)) ? { id } : null;
}
