/**
 * Optional Corbitrage social sign-in (Cloudflare Pages Function).
 *
 * Routes:
 *   GET  /api/auth/google/start
 *   GET  /api/auth/google/callback
 *   GET  /api/auth/facebook/start
 *   GET  /api/auth/facebook/callback
 *   GET  /api/auth/session
 *   POST /api/auth/logout
 *
 * Fail-closed: requires AUTH_LOGIN_ENABLED=true and a dedicated AUTH_DB D1 binding.
 * This file never touches the lead endpoint or stores provider access tokens.
 */

const SESSION_COOKIE = "__Host-corbitrage_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_SECONDS = 600;
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);\n
const EMAIL_TOKEN_SECONDS = 600;
const EMAIL_RE = /^[^\\s@]{1,64}@[^\\s@]{1,255}\\.[^\\s@]{2,}$/;

function htmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

async function allowRate(db, key, limit, now) {
  const keyHash = await sha256(key);
  const row = await db.prepare(
    "INSERT INTO auth_rate_limits (key_hash, window_start, request_count) VALUES (?, ?, 1) " +
    "ON CONFLICT(key_hash) DO UPDATE SET " +
    "request_count=CASE WHEN window_start<=? THEN 1 ELSE request_count+1 END, " +
    "window_start=CASE WHEN window_start<=? THEN ? ELSE window_start END " +
    "RETURNING request_count"
  ).bind(keyHash, now, now - 900, now - 900, now).first();
  return Number(row?.request_count || 0) <= limit;
}

async function sendMagicLink(email, token, env) {
  if (!env.ZOHO_CPAAS_API_KEY || !env.ZOHO_CPAAS_FROM_EMAIL) throw new Error("Transactional email is not configured");
  const base = new URL(env.AUTH_BASE_URL || "");
  if (base.protocol !== "https:" || base.pathname !== "/" || base.search || base.hash) throw new Error("Authentication base URL is not configured");
  const link = new URL("/api/auth/email/verify", base);
  link.searchParams.set("token", token);
  const safeLink = htmlEscape(link.toString());
  const response = await fetch("https://cpaas.zoho.com/v1.1/email", {
    method: "POST",
    headers: {
      "Authorization": `Zoho-enczapikey ${env.ZOHO_CPAAS_API_KEY}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify({
      from: { address: env.ZOHO_CPAAS_FROM_EMAIL, ...(env.ZOHO_CPAAS_FROM_NAME ? { name: env.ZOHO_CPAAS_FROM_NAME } : {}) },
      to: [{ email_address: { address: email } }],
      subject: "Your Corbitrage sign-in link",
      htmlbody: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#142536;max-width:560px;margin:auto"><h2>Sign in to Corbitrage</h2><p>Use the button below to sign in or create your Corbitrage website account.</p><p><a href="${safeLink}" style="display:inline-block;padding:12px 20px;background:#102a43;color:#fff;text-decoration:none;border-radius:6px">Sign in to Corbitrage</a></p><p>This link expires in 10 minutes and can be used only once. If you did not request it, you can ignore this email.</p><p style="font-size:12px;color:#607080">This is a transactional account-security email, not a marketing message.</p></div>`,
    }),
  });
  if (!response.ok) throw new Error("Zoho CPaaS rejected the transactional email");
  const result = await response.json();
  if (result.message !== "OK" || !Array.isArray(result.data) || result.data.length === 0) throw new Error("Zoho CPaaS did not accept the email");
}

async function startEmailLogin(request, env) {
  if (!sameOrigin(request)) return json({ error: "Origin not allowed." }, 403);
  const raw = await request.text();
  if (raw.length > 2048) return json({ error: "Invalid request." }, 400);
  let data;
  try { data = JSON.parse(raw); } catch { return json({ error: "Invalid request." }, 400); }
  const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email)) return json({ error: "Enter a valid email address." }, 422);

  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const allowedEmail = await allowRate(env.AUTH_DB, `email:${email}`, 3, now);
  const allowedIp = await allowRate(env.AUTH_DB, `ip:${ip}`, 10, now);
  if (!allowedEmail || !allowedIp) return json({ ok: true, message: "If the address can receive sign-in links, an email will arrive shortly." }, 202);

  const token = randomToken(32);
  const tokenHash = await sha256(token);
  await env.AUTH_DB.prepare("DELETE FROM auth_email_tokens WHERE email=? COLLATE NOCASE OR expires_at<=?")
    .bind(email, now).run();
  await env.AUTH_DB.prepare("INSERT INTO auth_email_tokens (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHash, email, now, now + EMAIL_TOKEN_SECONDS).run();

  try {
    await sendMagicLink(email, token, env);
  } catch {
    await env.AUTH_DB.prepare("DELETE FROM auth_email_tokens WHERE token_hash=?").bind(tokenHash).run();
    return json({ error: "Email sign-in is temporarily unavailable. Please try again later." }, 503);
  }
  return json({ ok: true, message: "If the address can receive sign-in links, an email will arrive shortly." }, 202);
}

async function showEmailConfirmation(request, env) {
  const token = new URL(request.url).searchParams.get("token") || "";
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return Response.redirect(new URL("/login.html?error=invalid-link", env.AUTH_BASE_URL), 302);
  }
  const row = await env.AUTH_DB.prepare(
    "SELECT token_hash FROM auth_email_tokens WHERE token_hash=? AND expires_at>?"
  ).bind(await sha256(token), Math.floor(Date.now() / 1000)).first();
  if (!row) return Response.redirect(new URL("/login.html?error=expired-link", env.AUTH_BASE_URL), 302);
  const safeToken = htmlEscape(token);
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirm sign-in | Corbitrage</title><meta name="referrer" content="no-referrer"><style>body{font:16px/1.5 system-ui,sans-serif;background:#f4f7fa;color:#142536;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px}main{max-width:420px;background:white;border:1px solid #dce4eb;border-radius:16px;padding:28px;text-align:center}button{padding:12px 20px;background:#102a43;color:white;border:0;border-radius:8px;font:600 15px system-ui;cursor:pointer}</style></head><body><main><h1>Confirm your sign-in</h1><p>Continue to sign in to your Corbitrage website account. This link expires in 10 minutes and can be used once.</p><form method="post" action="/api/auth/email/consume"><input type="hidden" name="token" value="${safeToken}"><button type="submit">Continue to Corbitrage</button></form></main></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" } }
  );
}

async function consumeEmailLogin(request, env) {
  if (!sameOrigin(request)) return json({ error: "Origin not allowed." }, 403);
  const form = await request.formData();
  const token = String(form.get("token") || "");
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
    return Response.redirect(new URL("/login.html?error=invalid-link", env.AUTH_BASE_URL), 303);
  }
  const now = Math.floor(Date.now() / 1000);
  const row = await env.AUTH_DB.prepare(
    "DELETE FROM auth_email_tokens WHERE token_hash=? AND expires_at>? RETURNING email"
  ).bind(await sha256(token), now).first();
  if (!row) return Response.redirect(new URL("/login.html?error=expired-link", env.AUTH_BASE_URL), 303);

  const email = String(row.email).toLowerCase();
  await env.AUTH_DB.prepare("UPDATE auth_users SET email_verified=1, updated_at=? WHERE email=? COLLATE NOCASE")
    .bind(now, email).run();
  const session = await completeLogin({ subject: email, email, emailVerified: true }, "email", env);
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL("/login.html?email=verified", env.AUTH_BASE_URL).toString(),
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Set-Cookie": sessionCookie(session),
    },
  });
}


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

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return Boolean(origin) && origin === new URL(request.url).origin;
}

async function startOAuth(request, env, provider) {
  if (!env.AUTH_DB) return json({ error: "Authentication storage is not configured." }, 503);
  const isGoogle = provider === "google";
  const clientId = isGoogle ? env.GOOGLE_CLIENT_ID : env.FACEBOOK_APP_ID;
  if (!clientId || (isGoogle ? !env.GOOGLE_CLIENT_SECRET : (!env.FACEBOOK_APP_SECRET || !/^v\d+\.\d+$/.test(env.FACEBOOK_GRAPH_VERSION || "")))) {
    return json({ error: `${provider} sign-in is not configured.` }, 503);
  }

  const state = randomToken();
  const nonce = randomToken();
  const verifier = randomToken(48);
  const challenge = await sha256(verifier);
  const now = Math.floor(Date.now() / 1000);
  await env.AUTH_DB.prepare(
    "INSERT INTO auth_oauth_states (state_hash, provider, nonce_hash, pkce_verifier, return_path, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(await sha256(state), provider, await sha256(nonce), verifier, safeReturnPath(new URL(request.url).searchParams.get("next")), now, now + OAUTH_SECONDS).run();

  const baseUrl = new URL(env.AUTH_BASE_URL || "");
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) return json({ error: "Authentication base URL is not configured." }, 503);
  const callback = new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
  const authUrl = new URL(isGoogle ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://www.facebook.com/v23.0/dialog/oauth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", callback);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", isGoogle ? "openid email" : "public_profile email");
  authUrl.searchParams.set("state", state);
  if (isGoogle) {
    authUrl.searchParams.set("nonce", nonce);
    authUrl.searchParams.set("code_challenge", challenge);
    authUrl.searchParams.set("code_challenge_method", "S256");
  }
  return Response.redirect(authUrl.toString(), 302);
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
  return { subject: String(claims.sub), email: claims.email.trim().toLowerCase(), emailVerified: true };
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
  let linked = await db.prepare(
    "SELECT u.id, u.email, u.email_verified FROM auth_identities i JOIN auth_users u ON u.id=i.user_id WHERE i.provider=? AND i.provider_subject=?"
  ).bind(provider, identity.subject).first();

  if (!linked) {
    let user = null;
    if (identity.email && identity.emailVerified) {
      user = await db.prepare("SELECT id FROM auth_users WHERE email=? COLLATE NOCASE").bind(identity.email).first();
    }
    // Unverified provider email is never used to link or overwrite an existing account.
    if (!user) {
      const userId = crypto.randomUUID();
      const safeEmail = identity.email && !identity.emailVerified
        ? await db.prepare("SELECT id FROM auth_users WHERE email=? COLLATE NOCASE").bind(identity.email).first() ? null : identity.email
        : identity.email;
      await db.prepare("INSERT INTO auth_users (id, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
        .bind(userId, safeEmail, identity.emailVerified ? 1 : 0, now, now).run();
      user = { id: userId };
    }
    await db.prepare("INSERT INTO auth_identities (id, user_id, provider, provider_subject, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(crypto.randomUUID(), user.id, provider, identity.subject, now).run();
    linked = { id: user.id };
  }
  return createSession(db, linked.id);
}

async function callback(request, env, provider) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || url.searchParams.has("error")) return json({ error: "Sign-in was cancelled or invalid." }, 400);
  const stateHash = await sha256(state);
  const row = await env.AUTH_DB.prepare(
    "DELETE FROM auth_oauth_states WHERE state_hash=? AND provider=? AND expires_at>? RETURNING nonce_hash, pkce_verifier, return_path"
  ).bind(stateHash, provider, Math.floor(Date.now() / 1000)).first();
  if (!row) return json({ error: "Sign-in session expired. Please try again." }, 400);

  const baseUrl = new URL(env.AUTH_BASE_URL || "");
  if (baseUrl.protocol !== "https:" || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) throw new Error("Authentication base URL is not configured");
  const callbackUrl = new URL(`/api/auth/${provider}/callback`, baseUrl).toString();
  const identity = provider === "google"
    ? await verifyGoogleIdToken(await exchangeGoogle(code, row.pkce_verifier, callbackUrl, env), env, row.nonce_hash)
    : await exchangeFacebook(code, callbackUrl, env);
  const session = await completeLogin(identity, provider, env);
  return new Response(null, {
    status: 302,
    headers: {
      Location: new URL(row.return_path, request.url).toString(),
      "Cache-Control": "no-store",
      "Set-Cookie": sessionCookie(session),
    },
  });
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
    if (request.method === "POST" && path === "email/start") return await startEmailLogin(request, env);
    if (request.method === "GET" && path === "email/verify") return await showEmailConfirmation(request, env);
    if (request.method === "POST" && path === "email/consume") return await consumeEmailLogin(request, env);

    if (request.method === "GET" && path === "session") {
      const token = cookieValue(request, SESSION_COOKIE);
      if (!token) return json({ authenticated: false });
      const hash = await sha256(token);
      const now = Math.floor(Date.now() / 1000);
      const session = await env.AUTH_DB.prepare(
        "SELECT u.id, u.email, u.email_verified, s.expires_at FROM auth_sessions s JOIN auth_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?"
      ).bind(hash, now).first();
      return session
        ? json({ authenticated: true, email: session.email, emailVerified: session.email_verified === 1 })
        : json({ authenticated: false });
    }

    if (request.method === "POST" && path === "logout") {
      if (!sameOrigin(request)) return json({ error: "Origin not allowed." }, 403);
      const token = cookieValue(request, SESSION_COOKIE);
      if (token) await env.AUTH_DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await sha256(token)).run();
      return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", 0) });
    }
    return json({ error: "Not found" }, 404);
  } catch {
    // Deliberately avoid logging tokens, provider responses, or user data.
    return json({ error: "Sign-in could not be completed. Please try again." }, 400);
  }
}
