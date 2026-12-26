import test from "node:test"; import assert from "node:assert/strict";
import { requestOtp, verifyOtp, readSession, normalizePhone } from "../../functions/lib/otp.js";
const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, m }; };
const mk = (o = {}) => ({ OTP_ENABLED: "true", OTP_PEPPER: "p".repeat(32), SESSION_SECRET: "s".repeat(32), WA_PHONE_ID: "1", WA_TEMPLATE: "t", WA_TOKEN: "x", OTP_KV: kv(), ...o });
const sendCapture = () => { const c = { otp: null }; c.fetch = async (_u, o) => { c.otp = JSON.parse(o.body).template.components[0].parameters[0].text; return { ok: true }; }; return c; };
test("disabled by default", async () => { const r = await requestOtp({ OTP_KV: kv() }, { phone: "9876543210", consent: true, ip: "1" }); assert.equal(r.status, 503); });
test("phone normalisation", () => { assert.equal(normalizePhone("+91 98765-43210"), "9876543210"); assert.equal(normalizePhone("1234567890"), null); });
test("consent required", async () => { const r = await requestOtp(mk(), { phone: "9876543210", consent: false, ip: "1" }); assert.equal(r.status, 422); });
test("happy path, session, single use", async () => {
  const env = mk(), c = sendCapture();
  assert.equal((await requestOtp(env, { phone: "9876543210", consent: true, ip: "1" }, { fetch: c.fetch })).status, 200);
  assert.match(c.otp, /^\d{6}$/);
  const v = await verifyOtp(env, { phone: "9876543210", code: c.otp });
  assert.equal(v.status, 200); assert.match(v.cookie, /HttpOnly; Secure/);
  assert.ok(await readSession(env, v.cookie.split(";")[0]));
  assert.equal((await verifyOtp(env, { phone: "9876543210", code: c.otp })).status, 401);
});
test("wrong code lockout after 5", async () => {
  const env = mk(), c = sendCapture(); await requestOtp(env, { phone: "9876543210", consent: true, ip: "1" }, { fetch: c.fetch });
  const bad = c.otp === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await verifyOtp(env, { phone: "9876543210", code: bad })).status, 401);
  assert.equal((await verifyOtp(env, { phone: "9876543210", code: c.otp })).status, 429);
});
test("rate limit 3 per hour per number", async () => {
  const env = mk(), c = sendCapture(); const s = [];
  for (let i = 0; i < 4; i++) s.push((await requestOtp(env, { phone: "9876543210", consent: true, ip: "9" }, { fetch: c.fetch })).status);
  assert.deepEqual(s, [200, 200, 200, 429]);
});
test("tampered or expired session rejected", async () => {
  const env = mk(); assert.equal(await readSession(env, "cb_sess=abc.9999999999.deadbeef"), null);
  assert.equal(await readSession(env, "cb_sess=abc.1.deadbeef"), null);
});
test("dry mode sends nothing", async () => { const r = await requestOtp(mk({ OTP_MODE: "dry" }), { phone: "9876543210", consent: true, ip: "1" }); assert.equal(r.body.dryRun, true); });
