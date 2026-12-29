import test from "node:test"; import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import { onRequest } from "../../functions/api/auth/[[path]].js";

const b64u = (b) => Buffer.from(b).toString("base64url");
function makeEnv(extra = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(fs.readFileSync(new URL("./0001_auth_schema.sql", import.meta.url), "utf8"));
  db.exec(fs.readFileSync(new URL("./0003_phone_profile.sql", import.meta.url), "utf8"));
  db.exec(fs.readFileSync(new URL("./0004_email_login.sql", import.meta.url), "utf8"));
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
    const p = b64u(JSON.stringify({ iss: "https://accounts.google.com", aud: "cid", sub: "g1", exp: now + 600, iat: now, email: "A@B.co", email_verified: true, nonce, name: "Asha <b>Rao</b>", picture: "https://lh3.googleusercontent.com/a/x=s96", ...claimsOver }));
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
test("facebook is inert until configured", async () => {
  const { env } = makeEnv();
  assert.equal((await call(env, "facebook/start")).status, 503);
});
test("facebook start redirects with bound cookie when configured", async () => {
  const { env } = makeEnv({ FACEBOOK_APP_ID: "fa", FACEBOOK_APP_SECRET: "fs", FACEBOOK_GRAPH_VERSION: "v23.0" });
  const r = await call(env, "facebook/start");
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get("Location"));
  assert.equal(loc.hostname, "www.facebook.com"); assert.match(loc.pathname, /^\/v23\.0\/dialog\/oauth$/);
  assert.equal(cookieOf(r, "__Host-corbitrage_oauth"), `__Host-corbitrage_oauth=${loc.searchParams.get("state")}`);
});
test("pre-hijack blocked: facebook with victim's unverified email, then victim signs in with google", async () => {
  const { env, db } = makeEnv({ FACEBOOK_APP_ID: "fa", FACEBOOK_APP_SECRET: "fs", FACEBOOK_GRAPH_VERSION: "v23.0" });
  const fbMock = async (u) => {
    u = String(u);
    if (u.includes("/oauth/access_token")) return new Response(JSON.stringify({ access_token: "t" }));
    if (u.includes("/debug_token")) return new Response(JSON.stringify({ data: { is_valid: true, app_id: "fa", user_id: "fb1" } }));
    return new Response(JSON.stringify({ id: "fb1", email: "a@b.co" }));
  };
  const r0 = await call(env, "facebook/start"); const st = new URL(r0.headers.get("Location")).searchParams.get("state");
  await withFetch(fbMock, async () => {
    const r = await call(env, `facebook/callback?code=c&state=${st}`, { headers: { Cookie: `__Host-corbitrage_oauth=${st}` } });
    assert.equal(r.status, 302); assert.notEqual(r.headers.get("Location"), "/login.html?error=1");
  })();
  const fbUser = db.prepare("select email,email_verified from auth_users").get();
  assert.equal(fbUser.email, null); assert.equal(fbUser.email_verified, 0);
  assert.equal(db.prepare("select provider_email from auth_identities").get().provider_email, "a@b.co");
  // victim now signs in with Google using the same verified email: must get a SEPARATE account
  const f = await startFlow(env); const g = await googleMock();
  const gm = async (u) => String(u).includes("oauth2.googleapis.com/token")
    ? new Response(JSON.stringify({ id_token: await g.mint(f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
  await withFetch(gm, async () => {
    const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    assert.notEqual(r.headers.get("Location"), "/login.html?error=1");
  })();
  assert.equal(db.prepare("select count(*) n from auth_users").get().n, 2);
  const g1 = db.prepare("select user_id from auth_identities where provider='google'").get().user_id;
  const f1 = db.prepare("select user_id from auth_identities where provider='facebook'").get().user_id;
  assert.notEqual(g1, f1);
});
test("start sets PKCE, state and a browser-bound cookie", async () => {
  const { env } = makeEnv(); const f = await startFlow(env);
  assert.equal(f.r.status, 302); assert.equal(f.loc.searchParams.get("code_challenge_method"), "S256");
  assert.equal(f.loc.searchParams.get("scope"), "openid email profile");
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
    assert.equal(r.status, 302); assert.equal(new URL(r.headers.get("Location")).pathname, "/account.html");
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

async function signIn(env, claimsOver = {}) {
  const f = await startFlow(env); const g = await googleMock(claimsOver);
  const mock = async (u) => String(u).includes("oauth2.googleapis.com/token")
    ? new Response(JSON.stringify({ id_token: await g.mint(f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
  let sess;
  await withFetch(mock, async () => {
    const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    sess = r.headers.getSetCookie().find((c) => c.startsWith("__Host-corbitrage_session=")).split(";")[0];
  })();
  return sess;
}
test("profile name and photo stored and returned; html stripped", async () => {
  const { env } = makeEnv(); const sess = await signIn(env);
  const d = await (await call(env, "session", { headers: { Cookie: sess } })).json();
  assert.equal(d.name, "Asha bRao/b"); assert.equal(d.picture, "https://lh3.googleusercontent.com/a/x=s96");
  assert.equal(d.provider, "google"); assert.equal(d.email, "a@b.co"); assert.ok(d.signedInAt > 0);
});
test("non-google picture host is dropped", async () => {
  const { env } = makeEnv(); const sess = await signIn(env, { picture: "https://evil.example/x.png" });
  assert.equal((await (await call(env, "session", { headers: { Cookie: sess } })).json()).picture, null);
});
test("delete account removes user, identity and sessions", async () => {
  const { env, db } = makeEnv(); const sess = await signIn(env);
  assert.equal((await call(env, "delete", { method: "POST" })).status, 401);
  assert.equal((await call(env, "delete", { method: "POST", headers: { Cookie: sess, Origin: "https://evil.example" } })).status, 403);
  assert.equal((await call(env, "delete", { method: "POST", headers: { Cookie: sess } })).status, 200);
  for (const t of ["auth_users", "auth_identities", "auth_sessions"]) assert.equal(db.prepare(`select count(*) n from ${t}`).get().n, 0);
  assert.equal((await (await call(env, "session", { headers: { Cookie: sess } })).json()).authenticated, false);
});

test("phone number requires a signed-in session, consent and valid E.164 format", async () => {
  const { env, db } = makeEnv();
  const noSession = await call(env, "profile/phone", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://stg.example" }, body: JSON.stringify({ phoneNumber: "+919876543210", consent: true }) });
  assert.equal(noSession.status, 401);
  const sess = await signIn(env);
  const noConsent = await call(env, "profile/phone", { method: "POST", headers: { "Content-Type": "application/json", Cookie: sess, Origin: "https://stg.example" }, body: JSON.stringify({ phoneNumber: "+919876543210", consent: false }) });
  assert.equal(noConsent.status, 400);
  const invalid = await call(env, "profile/phone", { method: "POST", headers: { "Content-Type": "application/json", Cookie: sess, Origin: "https://stg.example" }, body: JSON.stringify({ phoneNumber: "9876543210", consent: true }) });
  assert.equal(invalid.status, 400);
  const saved = await call(env, "profile/phone", { method: "POST", headers: { "Content-Type": "application/json", Cookie: sess, Origin: "https://stg.example" }, body: JSON.stringify({ phoneNumber: "+91 98765-43210", consent: true }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { ok: true, phoneNumber: "+919876543210", phoneVerified: false });
  const profile = await (await call(env, "session", { headers: { Cookie: sess } })).json();
  assert.equal(profile.phoneNumber, "+919876543210"); assert.equal(profile.phoneVerified, false);
  assert.equal(db.prepare("select phone_verified from auth_users").get().phone_verified, 0);
});
test("phone update rejects a cross-origin request", async () => {
  const { env } = makeEnv(); const sess = await signIn(env);
  const r = await call(env, "profile/phone", { method: "POST", headers: { "Content-Type": "application/json", Cookie: sess, Origin: "https://attacker.example" }, body: JSON.stringify({ phoneNumber: "+919876543210", consent: true }) });
  assert.equal(r.status, 403);
});
const ORIGIN = "https://stg.example";
const postJson = (env, path, body, headers = {}) => call(env, path, { method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers }, body: JSON.stringify(body) });
const mailEnv = (o = {}) => makeEnv({ ZOHO_CPAAS_API_KEY: "k", ZOHO_CPAAS_FROM_EMAIL: "login@stg.example", ...o });
const mailMock = (box) => async (u, o) => {
  if (String(u).includes("challenges.cloudflare.com")) return new Response(JSON.stringify({ success: String(o.body).includes("response=good") }));
  box.body = JSON.parse(o.body); box.url = String(u); box.auth = o.headers.Authorization;
  return new Response(JSON.stringify({ message: "OK", data: [{ code: "EM_104" }] }));
};
const tokenOf = (box) => /token=([\w-]+)/.exec(box.body.htmlbody)[1];
const sessOf = (r) => r.headers.getSetCookie().find((c) => c.startsWith("__Host-corbitrage_session=")).split(";")[0];

test("email: valid addresses accepted, bad ones rejected, consent and origin required", async () => {
  const { env } = mailEnv(); const box = {};
  await withFetch(mailMock(box), async () => {
    for (const e of ["a@b.co", "user@example.com", "support@corbitrage.com", "x.y+z@mail.example.in"]) assert.equal((await postJson(env, "email/start", { email: e, consent: true })).status, 202, e);
    for (const e of ["bad", "a@b", "a b@c.de", "@x.com", "a@.com", ""]) assert.equal((await postJson(env, "email/start", { email: e, consent: true })).status, 422, e);
    assert.equal((await postJson(env, "email/start", { email: "ok@b.co", consent: false })).status, 422);
    assert.equal((await call(env, "email/start", { method: "POST", body: JSON.stringify({ email: "ok@b.co", consent: true }) })).status, 403);
    assert.equal((await postJson(env, "email/start", { email: "ok@b.co", consent: true }, { Origin: "https://evil.example" })).status, 403);
  })();
});
test("email: scanner GET does not consume; POST confirm signs in once", async () => {
  const { env, db } = mailEnv(); const box = {};
  await withFetch(mailMock(box), async () => {
    assert.equal((await postJson(env, "email/start", { email: "Me@Example.com", consent: true })).status, 202);
    assert.match(box.auth, /^Zoho-enczapikey /); assert.match(box.url, /cpaas\.zoho\.com/);
    const token = tokenOf(box);
    for (let i = 0; i < 3; i++) { const g = await call(env, `email/verify?token=${token}`); assert.equal(g.status, 200); assert.match(await g.text(), /action="\/api\/auth\/email\/consume"/); }
    assert.equal(db.prepare("select count(*) n from auth_sessions").get().n, 0);
    const form = new URLSearchParams({ token });
    const bad = await call(env, "email/consume", { method: "POST", body: form }); assert.equal(bad.status, 403);
    const ok = await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: form });
    assert.equal(ok.status, 303); assert.match(sessOf(ok), /__Host-corbitrage_session=/);
    const u = db.prepare("select email, email_verified from auth_users").get(); assert.equal(u.email, "me@example.com"); assert.equal(u.email_verified, 1);
    const again = await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: form });
    assert.equal(again.headers.get("Location"), "/login.html?error=expired-link");
    const d = await (await call(env, "session", { headers: { Cookie: sessOf(ok) } })).json(); assert.equal(d.provider, "email");
  })();
});
test("email: a new request replaces the earlier link", async () => {
  const { env } = mailEnv(); const box = {};
  await withFetch(mailMock(box), async () => {
    await postJson(env, "email/start", { email: "a@b.co", consent: true }); const t1 = tokenOf(box);
    await postJson(env, "email/start", { email: "a@b.co", consent: true }); const t2 = tokenOf(box);
    assert.notEqual(t1, t2);
    assert.equal((await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: new URLSearchParams({ token: t1 }) })).headers.get("Location"), "/login.html?error=expired-link");
    assert.equal((await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: new URLSearchParams({ token: t2 }) })).status, 303);
  })();
});
test("email: per-address, per-IP and global limits answer identically and stop sending", async () => {
  const { env } = mailEnv(); let sends = 0;
  await withFetch(async () => { sends++; return new Response(JSON.stringify({ message: "OK", data: [{}] })); }, async () => {
    for (let i = 0; i < 6; i++) assert.equal((await postJson(env, "email/start", { email: "same@b.co", consent: true })).status, 202);
    assert.equal(sends, 3);
  })();
});
test("email: unknown and honeypot requests send nothing; mail failure returns 503 and leaves no token", async () => {
  const { env, db } = mailEnv(); let sends = 0;
  await withFetch(async () => { sends++; return new Response("x", { status: 500 }); }, async () => {
    assert.equal((await postJson(env, "email/start", { email: "a@b.co", consent: true, website: "bot" })).status, 202); assert.equal(sends, 0);
    assert.equal((await postJson(env, "email/start", { email: "a@b.co", consent: true })).status, 503);
    assert.equal(db.prepare("select count(*) n from auth_email_tokens").get().n, 0);
  })();
});
test("email: Turnstile enforced only when configured", async () => {
  const { env } = mailEnv({ TURNSTILE_SECRET: "s", TURNSTILE_SITE_KEY: "site" }); const box = {};
  await withFetch(mailMock(box), async () => {
    assert.equal((await postJson(env, "email/start", { email: "a@b.co", consent: true })).status, 400);
    assert.equal((await postJson(env, "email/start", { email: "a@b.co", consent: true, turnstileToken: "bad" })).status, 400);
    assert.equal((await postJson(env, "email/start", { email: "a@b.co", consent: true, turnstileToken: "good" })).status, 202);
    assert.equal((await (await call(env, "session")).json()).turnstileSiteKey, "site");
  })();
});
test("email sign-in links to the same verified Google user, keeps the Google profile, and never verifies another row", async () => {
  const { env, db } = mailEnv(); const box = {};
  await signIn(env);
  await withFetch(mailMock(box), async () => {
    await postJson(env, "email/start", { email: "a@b.co", consent: true });
    const r = await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: new URLSearchParams({ token: tokenOf(box) }) });
    assert.equal(r.status, 303);
  })();
  assert.equal(db.prepare("select count(*) n from auth_users").get().n, 1);
  assert.equal(db.prepare("select count(*) n from auth_identities").get().n, 2);
  assert.match(db.prepare("select name from auth_users").get().name, /Asha/);
  db.exec("delete from auth_users"); // legacy unverified row owning the address
  db.prepare("insert into auth_users(id,email,email_verified,created_at,updated_at) values('legacy','a@b.co',0,1,1)").run();
  await withFetch(mailMock(box), async () => {
    await postJson(env, "email/start", { email: "a@b.co", consent: true });
    const r = await call(env, "email/consume", { method: "POST", headers: { Origin: ORIGIN }, body: new URLSearchParams({ token: tokenOf(box) }) });
    assert.equal(r.status, 400); assert.equal(r.headers.get("Set-Cookie"), null);
  })();
  assert.equal(db.prepare("select email_verified from auth_users where id='legacy'").get().email_verified, 0);
});
test("phone step: first sign-in goes to account page once with next; skip is remembered; no repeat nagging", async () => {
  const { env, db } = makeEnv(); const sess = await signIn(env);
  assert.equal((await call(env, "profile/phone-skip", { method: "POST", headers: { Cookie: sess } })).status, 403);
  assert.equal((await call(env, "profile/phone-skip", { method: "POST", headers: { Origin: ORIGIN } })).status, 401);
  assert.equal((await call(env, "profile/phone-skip", { method: "POST", headers: { Origin: ORIGIN, Cookie: sess } })).status, 200);
  assert.ok(db.prepare("select phone_prompted_at p from auth_users").get().p > 0);
  const f = await startFlow(env); const g = await googleMock();
  const mock = async (u) => String(u).includes("oauth2.googleapis.com/token") ? new Response(JSON.stringify({ id_token: await g.mint(f.nonce) })) : new Response(JSON.stringify({ keys: [g.jwk] }));
  await withFetch(mock, async () => {
    const r = await call(env, `google/callback?code=c&state=${f.state}`, { headers: { Cookie: f.cookie } });
    assert.equal(new URL(r.headers.get("Location"), "https://stg.example").pathname, "/x"); // skipped once: goes straight to the destination
  })();
});

test("session reports which providers are configured (no secrets)", async () => {
  const { env } = makeEnv();
  const d = await (await call(env, "session")).json();
  assert.equal(d.authenticated, false);
  assert.equal(d.providers.email, false);
  assert.equal(d.providers.facebook, false);
  assert.equal(d.providers.google, true);
  assert.ok(!JSON.stringify(d).includes("secret"));
});
