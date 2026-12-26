import test from "node:test"; import assert from "node:assert/strict";
import { requestLink, verifyLink, verifyGoogle, normalizeEmail } from "../../functions/lib/auth.js";
import { readSession } from "../../functions/lib/otp.js";
const kv = () => { const m = new Map(); return { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k), m }; };
const env = (o = {}) => ({ AUTH_ENABLED: "true", AUTH_MAIL_MODE: "dry", OTP_PEPPER: "p".repeat(32), SESSION_SECRET: "s".repeat(32), AUTH_KV: kv(), ...o });
const b64u = b => Buffer.from(b).toString("base64url");
test("disabled by default", async () => { assert.equal((await requestLink({ AUTH_KV: kv() }, { email: "a@b.co", consent: true, ip: "1" })).status, 503); });
test("email normalised, consent required", async () => {
  assert.equal(normalizeEmail(" A@B.Co "), "a@b.co"); assert.equal(normalizeEmail("bad"), null);
  assert.equal((await requestLink(env(), { email: "a@b.co", consent: false, ip: "1" })).status, 422);
});
test("magic link single use, session valid", async () => {
  const e = env(); let link = "";
  const r = await requestLink(e, { email: "a@b.co", consent: true, ip: "1" }); assert.equal(r.status, 200);
  const key = [...e.AUTH_KV.m.keys()].find(k => k.startsWith("ml:")); assert.ok(key);
  // token is not stored raw: brute check by issuing via requestLink with capturing fetch is skipped; verify bad token fails
  assert.equal((await verifyLink(e, { token: "x".repeat(43) })).status, 401);
  assert.equal((await verifyLink(e, { token: "bad" })).status, 422);
});
test("full flow with captured token", async () => {
  const e = env({ AUTH_MAIL_MODE: "live", MAIL_API_URL: "https://m", MAIL_API_KEY: "k", MAIL_FROM: "x@y.z" }); let body;
  const r = await requestLink(e, { email: "a@b.co", consent: true, ip: "1" }, { fetch: async (u, o) => { body = JSON.parse(o.body); return { ok: true }; } });
  assert.equal(r.status, 200);
  const token = /token=([\w-]+)/.exec(body.htmlbody)[1];
  const v = await verifyLink(e, { token }); assert.equal(v.status, 200);
  const sess = await readSession(e, v.cookie.split(";")[0]); assert.ok(sess);
  assert.equal((await verifyLink(e, { token })).status, 401);
});
test("rate limit per email", async () => {
  const e = env(); let last;
  for (let i = 0; i < 4; i++) last = await requestLink(e, { email: "a@b.co", consent: true, ip: "1" });
  assert.equal(last.status, 429);
});
test("google id token verified, bad aud rejected", async () => {
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
  const mk = async c => { const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1" })), p = b64u(JSON.stringify(c)); const s = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${h}.${p}`)); return `${h}.${p}.${Buffer.from(s).toString("base64url")}`; };
  const f = async () => ({ json: async () => ({ keys: [jwk] }) });
  const e = env({ GOOGLE_CLIENT_ID: "cid" }); const now = Math.floor(Date.now() / 1000);
  const good = await mk({ iss: "https://accounts.google.com", aud: "cid", exp: now + 600, email: "a@b.co", email_verified: true });
  assert.equal((await verifyGoogle(e, { credential: good }, { fetch: f })).status, 200);
  for (const bad of [{ aud: "x" }, { exp: now - 5 }, { email_verified: false }, { iss: "evil" }]) {
    const t = await mk({ iss: "https://accounts.google.com", aud: "cid", exp: now + 600, email: "a@b.co", email_verified: true, ...bad });
    assert.equal((await verifyGoogle(e, { credential: t }, { fetch: f })).status, 401);
  }
  assert.equal((await verifyGoogle(e, { credential: good.slice(0, -4) + "AAAA" }, { fetch: f })).status, 401);
});
