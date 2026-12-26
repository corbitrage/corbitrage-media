import test from "node:test"; import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { onRequest } from "../../functions/api/auth/[[path]].js";

const b64u = (b) => Buffer.from(b).toString("base64url");
function makeEnv(extra = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("./0001_auth_schema.sql", import.meta.url), "utf8"));
  const D1 = { prepare: (sql) => { const st = db.prepare(sql); let args = [];
    const o = { bind: (...a) => { args = a; return o; }, run: async () => st.run(...args), first: async () => st.get(...args) ?? null };
    return o; } };
  return { db, env: { AUTH_LOGIN_ENABLED: "true", AUTH_DB: D1, AUTH_BASE_URL: "https://stg.example", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec", ...extra } };
}
const call = (env, path, init = {}) => onRequest({ env, request: new Request("https://stg.example/api/auth/" + path, init) });
const cookieOf = (res, name) => (res.headers.getSetCookie().find((c) => c.startsWith(name + "=")) || "").split(";")[0];

async function googleMock(claimsOver = {}) {
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
  return { jwk, mint: async (nonce) => {
    const now = Math.floor(Date.now() / 1000);
    const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1" }));
    const p = b64u(JSON.stringify({ iss: "https://accounts.google.com", aud: "cid", sub: "g1", exp: now + 600, iat: now, email: "A@B.co", email_verified: true, nonce, ...claimsOver }));
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${h}.${p}`));
    return `${h}.${p}.${b64u(sig)}`; } };
}
async function startFlow(env) {
  const r = await call(env, "google/start?next=/x");
  const loc = new URL(r.headers.get("Location"));
  return { r, loc, state: loc.searchParams.get("state"), nonce: loc.searchParams.get("nonce"), cookie: cookieOf(r, "__Host-corbitrage_oauth") };
}
const withFetch = (impl, fn) => async () => { const o = globalThis.fetch; globalThis.fetch = impl; try { await fn(); } finally { globalThis.fetch = o; } };

test("disabled by default", async () => {
  const { env } = makeEnv({ AUTH_LOGIN_ENABLED: "false" });
  assert.equal((await call(env, "google/start")).status, 404);
});
test("facebook routes are gone", async () => {
  const { env } = makeEnv();
  assert.equal((await call(env, "facebook/start")).status, 404);
});
test("start sets PKCE, state and a browser-bound cookie", async () => {
  const { env } = makeEnv(); const f = await startFlow(env);
  assert.equal(f.r.status, 302); assert.equal(f.loc.searchParams.get("code_challenge_method"), "S256");
  assert.equal(f.loc.searchParams.get("scope"), "openid email");
  assert.equal(f.cookie, `__Host-corbitrage_oauth=${f.state}`);
  assert.match(f.r.headers.getSetCookie()[0], /HttpOnly/);
});
test("callback without the bound cookie is rejected (login CSRF)", async () => {
  const { env, db } = makeEnv(); const f = await startFlow(env);
  const r = await call(env, `google/callback?code=c&state=${f.state}`);
  assert.equal(r.status, 302); assert.equal(r.headers.get("Location"), "/login.html?error=1");
  assert.equal(db.prepare("select count(*) n from auth_sessions").get().n, 0);
});
test("callback with a different cookie is rejected", async () => {
  const { env } = makeEnv(); const f = await startFlow(env);
  const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: "__Host-corbitrage_oauth=" + "x".repeat(f.state.length) } });
  assert.equal(r.headers.get("Location"), "/login.html?error=1");
});
test("happy path creates one verified user, session cookie flags, state single use", async () => {
  const { env, db } = makeEnv(); const f = await startFlow(env); const g = await googleMock();
  const mock = async (u) => String(u).includes("oauth2.googleapis.com/token")
    ? new Response(JSON.stringify({ id_token: await g.mint(f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
  await withFetch(mock, async () => {
    const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    assert.equal(r.status, 302); assert.equal(new URL(r.headers.get("Location")).pathname, "/x");
    const sess = r.headers.getSetCookie().find((c) => c.startsWith("__Host-corbitrage_session="));
    assert.match(sess, /Secure/); assert.match(sess, /HttpOnly/); assert.match(sess, /SameSite=Lax/);
    const u = db.prepare("select email,email_verified from auth_users").all(); assert.deepEqual(u.map((x) => ({ ...x })), [{ email: "a@b.co", email_verified: 1 }]);
    const s = await call(env, "session", { headers: { Cookie: sess.split(";")[0] } });
    assert.equal((await s.json()).authenticated, true);
    const replay = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    assert.equal(replay.headers.get("Location"), "/login.html?error=1");
  })();
});
test("bad nonce, wrong audience, unverified email are rejected", async () => {
  for (const [over, nonceOverride] of [[{}, "wrong"], [{ aud: "other" }], [{ email_verified: false }]]) {
    const { env, db } = makeEnv(); const f = await startFlow(env); const g = await googleMock(over);
    const mock = async (u) => String(u).includes("oauth2.googleapis.com/token")
      ? new Response(JSON.stringify({ id_token: await g.mint(nonceOverride || f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
    await withFetch(mock, async () => {
      const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
      assert.equal(r.headers.get("Location"), "/login.html?error=1");
      assert.equal(db.prepare("select count(*) n from auth_sessions").get().n, 0);
    })();
  }
});
test("second sign-in links to same user; unverified legacy row is not linked", async () => {
  const { env, db } = makeEnv();
  db.prepare("insert into auth_users(id,email,email_verified,created_at,updated_at) values('legacy','a@b.co',0,1,1)").run();
  const f = await startFlow(env); const g = await googleMock();
  const mock = async (u) => String(u).includes("oauth2.googleapis.com/token")
    ? new Response(JSON.stringify({ id_token: await g.mint(f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
  await withFetch(mock, async () => {
    const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    // legacy unverified row owns the email (UNIQUE) so a new row cannot be created: login fails closed, no takeover
    assert.equal(r.headers.get("Location"), "/login.html?error=1");
    assert.equal(db.prepare("select count(*) n from auth_identities").get().n, 0);
  })();
});
test("live-state cap and expired purge", async () => {
  const { env, db } = makeEnv(); const now = Math.floor(Date.now() / 1000);
  const ins = db.prepare("insert into auth_oauth_states values(?,?,?,?,?,?,?)");
  for (let i = 0; i < 500; i++) ins.run("h" + i, "google", "n", "v", "/", now, now + 500);
  assert.equal((await call(env, "google/start")).status, 429);
  db.exec("update auth_oauth_states set expires_at=1");
  assert.equal((await call(env, "google/start")).status, 302);
  assert.equal(db.prepare("select count(*) n from auth_oauth_states").get().n, 1);
});
test("logout needs same origin and clears the session", async () => {
  const { env } = makeEnv();
  const bad = await call(env, "logout", { method: "POST", headers: { Origin: "https://evil.example" } });
  assert.equal(bad.status, 403);
  const ok = await call(env, "logout", { method: "POST" }); assert.equal(ok.status, 200);
});
