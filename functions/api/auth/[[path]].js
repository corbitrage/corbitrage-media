/**
 * Optional Corbitrage social sign-in (Cloudflare Pages Function).
 *
 * Routes:
 *   GET  /api/auth/google/start
 *   GET  /api/auth/google/callback
 *   GET  /api/auth/facebook/start
 *   GET  /api/auth/facebook/callback
 *   GET  /api/auth/session
 *   POST /api/auth/profile/phone
 *   POST /api/auth/logout
 *   POST /api/auth/delete   (deletes the signed-in account and its sessions)
 *
 * Fail-closed: requires AUTH_LOGIN_ENABLED=true and a dedicated AUTH_DB D1 binding.
 * This file never touches the lead endpoint or stores provider access tokens.
 */

const SESSION_COOKIE = "__Host-corbitrage_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_SECONDS = 600;
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

function base64url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64url(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return base64url(data);
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return base64url(new Uint8Array(digest));
}

function safeReturnPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  try {
    const parsed = new URL(value, "https://corbitrage.invalid");
    return parsed.origin === "https://corbitrage.invalid" ? parsed.pathname + parsed.search + parsed.hash : "/";
  } catch {
    return "/";
  }
}

function cookieValue(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return "";
}

function sessionCookie(token, maxAge = SESSION_SECONDS) {
  return `${SESSION_COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function timingSafeEqual(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function failRedirect() {
  return new Response(null, { status: 302, headers: { Location: "/login.html?error=1", "Cache-Control": "no-store",
    "Set-Cookie": `${OAUTH_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0` } });
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

const OAUTH_COOKIE = "__Host-corbitrage_oauth";
const MAX_LIVE_STATES = 500;

async function startOAuth(request, env, provider) {
  const isGoogle = provider === "google";
  if (!env.AUTH_DB) return json({ error: "Authentication storage is not configured." }, 503);
  const clientId = isGoogle ? env.GOOGLE_CLIENT_ID : env.FACEBOOK_APP_ID;
  if (!clientId || (isGoogle ? !env.GOOGLE_CLIENT_SECRET : (!env.FACEBOOK_APP_SECRET || !/^v\d+\.\d+$/.test(env.FACEBOOK_GRAPH_VERSION || "")))) {
    return json({ error: `${provider} sign-in is not configured.` }, 503);
  }
  const baseUrl = new URL(env.AUTH_BASE_URL || "");
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) return json({ error: "Authentication base URL is not configured." }, 503);

  const now = Math.floor(Date.now() / 1000);
  // Bound unauthenticated writes: purge expired rows, refuse when too many live states exist.
  await env.AUTH_DB.prepare("DELETE FROM auth_oauth_states WHERE expires_at<=?").bind(now).run();
  await env.AUTH_DB.prepare("DELETE FROM auth_sessions WHERE expires_at<=?").bind(now).run();
  const live = await env.AUTH_DB.prepare("SELECT COUNT(*) AS n FROM auth_oauth_states").first();
  if (live && live.n >= MAX_LIVE_STATES) return json({ error: "Too many sign-in attempts. Please try again shortly." }, 429);

  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken(48);
  const challenge = await sha256(verifier);
  await env.AUTH_DB.prepare(
    "INSERT INTO auth_oauth_states (state_hash, provider, nonce_hash, pkce_verifier, return_path, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(await sha256(state), provider, await sha256(nonce), verifier, safeReturnPath(new URL(request.url).searchParams.get("next")), now, now + OAUTH_SECONDS).run();

  const callback = new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
  const authUrl = new URL(isGoogle ? "https://accounts.google.com/o/oauth2/v2/auth" : `https://www.facebook.com/${env.FACEBOOK_GRAPH_VERSION}/dialog/oauth`);
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", callback);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", isGoogle ? "openid email profile" : "public_profile email");
  authUrl.searchParams.set("state", state);
  if (isGoogle) {
    authUrl.searchParams.set("nonce", nonce);
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
  }
  // Bind the flow to this browser (prevents login CSRF): the callback must present the same state in a cookie.
  return new Response(null, { status: 302, headers: {
    Location: authUrl.toString(), "Cache-Control": "no-store",
    "Set-Cookie": `${OAUTH_COOKIE}=${state}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${OAUTH_SECONDS}`,
  } });
}

async function verifyGoogleIdToken(idToken, env, expectedNonceHash) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Invalid identity token");
  const header = JSON.parse(new TextDecoder().decode(fromBase64url(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(fromBase64url(parts[1])));
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported identity token");
  if (!GOOGLE_ISSUERS.has(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID) throw new Error("Invalid token issuer or audience");
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims.exp) || claims.exp <= now || claims.iat > now + 60) throw new Error("Expired identity token");
  if (claims.email_verified !== true || typeof claims.email !== "string") throw new Error("Google email is not verified");
  if (await sha256(String(claims.nonce || "")) !== expectedNonceHash) throw new Error("Invalid identity token nonce");

  const jwksResponse = await fetch("https://www.googleapis.com/oauth2/v3/certs", { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!jwksResponse.ok) throw new Error("Could not validate Google identity");
  const jwks = await jwksResponse.json();
  const jwk = jwks.keys?.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Unknown Google signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", key, fromBase64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  if (!valid) throw new Error("Invalid Google identity signature");
  const name = typeof claims.name === "string" ? claims.name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 100) : null;
  let picture = null;
  try {
    const u = new URL(String(claims.picture || ""));
    if (u.protocol === "https:" && /(^|\.)googleusercontent\.com$/.test(u.hostname) && u.href.length <= 500) picture = u.href;
  } catch {}
  return { subject: String(claims.sub), email: claims.email.trim().toLowerCase(), emailVerified: true, name: name || null, picture };
}

async function exchangeGoogle(code, verifier, callback, env) {
  const body = new URLSearchParams({
    code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: callback, grant_type: "authorization_code", code_verifier: verifier,
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body,
  });
  if (!response.ok) throw new Error("Google sign-in could not be completed");
  const tokens = await response.json();
  if (!tokens.id_token) throw new Error("Google did not return an identity token");
  return tokens.id_token;
}

async function exchangeFacebook(code, callback, env) {
  const url = new URL(`https://graph.facebook.com/${env.FACEBOOK_GRAPH_VERSION}/oauth/access_token`);
  url.search = new URLSearchParams({
    client_id: env.FACEBOOK_APP_ID, client_secret: env.FACEBOOK_APP_SECRET,
    redirect_uri: callback, code,
  }).toString();
  const response = await fetch(url);
  if (!response.ok) throw new Error("Facebook sign-in could not be completed");
  const token = await response.json();
  if (!token.access_token) throw new Error("Facebook did not return an access token");

  const debugUrl = new URL(`https://graph.facebook.com/${env.FACEBOOK_GRAPH_VERSION}/debug_token`);
  debugUrl.search = new URLSearchParams({
    input_token: token.access_token,
    access_token: `${env.FACEBOOK_APP_ID}|${env.FACEBOOK_APP_SECRET}`,
  }).toString();
  const debugResponse = await fetch(debugUrl);
  if (!debugResponse.ok) throw new Error("Facebook identity could not be validated");
  const debug = await debugResponse.json();
  if (!debug.data?.is_valid || String(debug.data.app_id) !== String(env.FACEBOOK_APP_ID) || !debug.data.user_id) {
    throw new Error("Invalid Facebook identity");
  }

  const profileUrl = new URL(`https://graph.facebook.com/${env.FACEBOOK_GRAPH_VERSION}/me`);
  profileUrl.search = new URLSearchParams({ fields: "id,email", access_token: token.access_token }).toString();
  const profileResponse = await fetch(profileUrl);
  if (!profileResponse.ok) throw new Error("Facebook profile could not be read");
  const profile = await profileResponse.json();
  if (String(profile.id) !== String(debug.data.user_id)) throw new Error("Facebook identity mismatch");
  // Meta does not provide a reliable email_verified claim in this flow. Never auto-link by email.
  return { subject: String(profile.id), email: typeof profile.email === "string" ? profile.email.trim().toLowerCase() : null, emailVerified: false };
}

async function createSession(db, userId) {
  const token = randomToken();
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256(token), userId, now, now + SESSION_SECONDS, now).run();
  return token;
}

async function completeLogin(identity, provider, env) {
  const db = env.AUTH_DB;
  const now = Math.floor(Date.now() / 1000);
  let linked = await db.prepare("SELECT user_id AS id FROM auth_identities WHERE provider=? AND provider_subject=?")
    .bind(provider, identity.subject).first();
  if (!linked) {
    // Only a provider-verified email may be stored on the user or used to link accounts.
    // An unverified email (e.g. Facebook) is kept only on the identity row, never trusted.
    const verified = identity.emailVerified && identity.email;
    let user = verified
      ? await db.prepare("SELECT id FROM auth_users WHERE email=? COLLATE NOCASE AND email_verified=1").bind(identity.email).first()
      : null;
    if (!user) {
      const userId = crypto.randomUUID();
      await db.prepare("INSERT INTO auth_users (id, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
        .bind(userId, verified ? identity.email : null, verified ? 1 : 0, now, now).run();
      user = { id: userId };
    }
    await db.prepare("INSERT INTO auth_identities (id, user_id, provider, provider_subject, provider_email, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), user.id, provider, identity.subject, identity.email || null, now).run();
    linked = { id: user.id };
  }
  if (identity.name !== undefined) {
    await db.prepare("UPDATE auth_users SET name=?, picture_url=?, updated_at=? WHERE id=?")
      .bind(identity.name || null, identity.picture || null, now, linked.id).run();
  }
  return createSession(db, linked.id);
}

async function callback(request, env, provider) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || url.searchParams.has("error")) return failRedirect();
  const bound = cookieValue(request, OAUTH_COOKIE);
  if (!bound || bound.length !== state.length || !timingSafeEqual(bound, state)) return failRedirect();
  const stateHash = await sha256(state);
  const row = await env.AUTH_DB.prepare(
    "DELETE FROM auth_oauth_states WHERE state_hash=? AND provider=? AND expires_at>? RETURNING nonce_hash, pkce_verifier, return_path"
  ).bind(stateHash, provider, Math.floor(Date.now() / 1000)).first();
  if (!row) return failRedirect();

  const baseUrl = new URL(env.AUTH_BASE_URL || "");
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) throw new Error("Authentication base URL is not configured");
  const callbackUrl = new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
  const identity = provider === "google"
    ? await verifyGoogleIdToken(await exchangeGoogle(code, row.pkce_verifier, callbackUrl, env), env, row.nonce_hash)
    : await exchangeFacebook(code, callbackUrl, env);
  const session = await completeLogin(identity, provider, env);
  const sessionHash = await sha256(session);
  const profile = await env.AUTH_DB.prepare(
    "SELECT u.phone_number FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=?"
  ).bind(sessionHash).first();
  const destination = profile && profile.phone_number ? row.return_path : "/account.html?complete=phone";
  const headers = new Headers({ Location: new URL(destination, request.url).toString(), "Cache-Control": "no-store" });
  headers.append("Set-Cookie", sessionCookie(session));
  headers.append("Set-Cookie", `${OAUTH_COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`);
  return new Response(null, { status: 302, headers });
}

export async function onRequest({ request, env }) {
  if (env.AUTH_LOGIN_ENABLED !== "true") return json({ error: "Not found" }, 404);
  if (!env.AUTH_DB) return json({ error: "Authentication is not configured." }, 503);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/auth\/?/, "").replace(/\/$/, "");

  try {
    if (request.method === "GET" && path === "google/start") return await startOAuth(request, env, "google");
    if (request.method === "GET" && path === "google/callback") return await callback(request, env, "google");
    if (request.method === "GET" && path === "facebook/start") return await startOAuth(request, env, "facebook");
    if (request.method === "GET" && path === "facebook/callback") return await callback(request, env, "facebook");

    if (request.method === "GET" && path === "session") {
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) return json({ authenticated: false });
      const hash = await sha256(token);
      const now = Math.floor(Date.now() / 1000);
      const session = await env.AUTH_DB.prepare(
        "SELECT u.id, u.email, u.email_verified, u.name, u.picture_url, u.phone_number, u.phone_verified, s.created_at, s.expires_at, (SELECT provider FROM auth_identities WHERE user_id=u.id LIMIT 1) AS provider FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?"
      ).bind(hash, now).first();
      return session
        ? json({ authenticated: true, email: session.email, emailVerified: session.email_verified === 1, name: session.name, picture: session.picture_url, phoneNumber: session.phone_number, phoneVerified: session.phone_verified === 1, provider: session.provider, signedInAt: session.created_at })
        : json({ authenticated: false });
    }

    if (request.method === "POST" && path === "profile/phone") {
      const origin = request.headers.get("Origin");
      if (!origin || origin !== new URL(request.url).origin) return json({ error: "Origin not allowed." }, 403);
      if (!(request.headers.get("Content-Type") || "").toLowerCase().includes("application/json")) return json({ error: "A JSON request is required." }, 415);
      const declaredLength = Number(request.headers.get("Content-Length") || 0);
      if (declaredLength > 1024) return json({ error: "Request is too large." }, 413);
      const raw = await request.text();
      if (raw.length > 1024) return json({ error: "Request is too large." }, 413);
      let body;
      try { body = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
      if (!body || body.consent !== true || typeof body.phoneNumber !== "string") return json({ error: "Enter a phone number and provide consent." }, 400);
      const phoneNumber = body.phoneNumber.trim().replace(/[()\s.-]/g, "");
      if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) return json({ error: "Enter a valid international number, including country code (for example, +919876543210)." }, 400);
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) return json({ error: "Sign in to save your phone number." }, 401);
      const now = Math.floor(Date.now() / 1000);
      const current = await env.AUTH_DB.prepare("SELECT user_id FROM auth_sessions WHERE token_hash=? AND expires_at>?").bind(await sha256(token), now).first();
      if (!current) return json({ error: "Your session has expired. Please sign in again." }, 401);
      await env.AUTH_DB.prepare("UPDATE auth_users SET phone_number=?, phone_verified=0, phone_updated_at=?, phone_consent_at=?, updated_at=? WHERE id=?")
        .bind(phoneNumber, now, now, now, current.user_id).run();
      return json({ ok: true, phoneNumber, phoneVerified: false });
    }

    if (request.method === "POST" && path === "logout") {
      if (!sameOrigin(request)) return json({ error: "Origin not allowed." }, 403);
      const token = cookieValue(request, SESSION_COOKIE);
      if (token) await env.AUTH_DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256(token)).run();
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }
    if (request.method === "POST" && path === "delete") {
      if (!sameOrigin(request)) return json({ error: "Origin not allowed." }, 403);
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) return json({ error: "Not signed in." }, 401);
      const now = Math.floor(Date.now() / 1000);
      const row = await env.AUTH_DB.prepare("SELECT user_id FROM auth_sessions WHERE token_hash=? AND expires_at>?").bind(await sha256(token), now).first();
      if (!row) return json({ error: "Not signed in." }, 401);
      await env.AUTH_DB.prepare("DELETE FROM auth_sessions WHERE user_id=?").bind(row.user_id).run();
      await env.AUTH_DB.prepare("DELETE FROM auth_identities WHERE user_id=?").bind(row.user_id).run();
      await env.AUTH_DB.prepare("DELETE FROM auth_users WHERE id=?").bind(row.user_id).run();
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }
    return json({ error: "Not found" }, 404);
  } catch {
    // Deliberately avoid logging tokens, provider responses, or user data.
    return path.endsWith("/callback") ? failRedirect() : json({ error: "Sign-in could not be completed. Please try again." }, 400);
  }
}
