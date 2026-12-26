# Corbitrage website authentication — source-only implementation

Status: implementation scaffold / not enabled. This branch is isolated from production.

Repository: `corbitrage/corbitrage-media`
Branch: `auth-login`
Base: `main`

## Objective

Implement two independent sign-in methods for the optional Corbitrage website account:
1. Google sign-in (OpenID Connect authorization-code flow).
2. Passwordless email magic link.

Anonymous website browsing must continue to work. No investor profile, PAN, Aadhaar, bank details, KYC documents, portfolio, holdings, transactions or financial-planning data is part of this authentication build.

## Hard safety boundaries

- Feature flag `AUTH_LOGIN_ENABLED` must be absent/false by default. All auth routes fail closed while disabled.
- Source-only on this branch. No merge, deployment, Cloudflare setting/binding/secret change, DNS change, database provisioning or live email send.
- Do not alter `main`, production website behaviour, existing lead endpoint, CORS/consent/honeypot protections, Make scenario 8646802, Zoho Mail/MX, social accounts/posts or WhatsApp number.
- Do not use WhatsApp OTP or WhatsApp as a login factor.
- Do not store investor or financial data. Authentication records are limited to verified email, provider subject, opaque internal user ID, token/session hashes, timestamps and security/audit metadata.
- Never store raw magic-link tokens, OAuth access/refresh tokens, ID tokens, secrets or session cookies in logs or database.
- No automatic deployment or production activation.

## Authentication design

### Google

Use Google OpenID Connect authorization-code flow with:
- exact redirect URI allowlist;
- cryptographically random state and nonce;
- PKCE (S256);
- server-side code exchange;
- signature, issuer, audience, expiry and nonce validation against Google's published JWKS;
- email verification required;
- no client-side trust in decoded tokens;
- no Google access/refresh token retention unless a separately reviewed feature requires it (this build does not).

### Email magic link

- User enters an email address; response is generic regardless of whether an account exists.
- Generate a cryptographically random, single-use token with a short expiry (recommended 10 minutes).
- Store only a SHA-256 token hash, bound to the normalised email and purpose.
- Consume atomically once; reject expired, replayed, malformed and already-consumed tokens.
- Rate-limit by IP and email hash; do not expose account enumeration.
- Email delivery is a server-side provider call only. Do not send until Zoho CPaaS account review is approved and a staging sender/delivery test is separately authorised.
- Never log the magic URL or raw token.

### Session

- Issue a random opaque session token; store only its hash.
- Cookie: Secure, HttpOnly, SameSite=Lax, Path=/, bounded Max-Age; no Domain attribute unless explicitly required.
- Rotate session on sign-in; invalidate on logout; enforce idle and absolute expiry.
- CSRF protection for state-changing authenticated requests.
- Avoid localStorage/sessionStorage for credentials.
- Authentication must not grant access to investor data or transaction execution.

## Required configuration (not created here)

- Google OAuth client ID and secret, authorised origins and exact callback URL.
- A dedicated auth-only storage binding (KV or D1) with TTL/retention controls; do not reuse lead data storage.
- Zoho CPaaS sender/API configuration after account review and approved staging test.
- `AUTH_LOGIN_ENABLED=false` in every environment until security review is complete.

Secrets must be configured outside GitHub and never committed. Do not reuse the lead webhook secret.

## API contract (proposed)

- `POST /api/auth/email/start` — request a magic link; generic response.
- `GET /api/auth/email/verify?token=...` — atomically consume token and issue session.
- `GET /api/auth/google/start` — initiate OIDC flow.
- `GET /api/auth/google/callback` — validate OIDC response and issue session.
- `GET /api/auth/session` — return minimal signed-in state, no sensitive profile data.
- `POST /api/auth/logout` — revoke session and clear cookie.

All routes must return a disabled/not-found response when the feature flag is false. No auth route may call or modify the existing lead webhook.

## Acceptance tests before any staging enablement

1. Feature flag absent/false: all auth routes fail closed; anonymous pages and existing lead form work unchanged.
2. Google: valid login succeeds; wrong audience, issuer, signature, nonce, state, redirect URI, expired token and replay fail.
3. Email: valid link succeeds once; expired, malformed, wrong-purpose and replayed links fail.
4. Email-start responses do not reveal whether an address is registered.
5. Rate limits apply; CSRF and session fixation tests pass.
6. Logout invalidates the server-side session; cookie flags are verified.
7. No raw token, OTP, credential, email link, access token or session secret appears in logs.
8. No investor/financial/KYC fields or tables are introduced.
9. No production files, bindings, secrets, DNS, deployment settings, WhatsApp settings or existing lead safeguards are changed.
10. A security review and explicit approval precede any staging enablement; a separate approval is required for production.

## Dependency gates

This branch can contain source and tests only until:
- the exact Cloudflare Pages runtime and existing deployment conventions are inspected;
- the dedicated storage option is selected and approved;
- Google OAuth app configuration is created by the account owner;
- Zoho CPaaS account review is approved and staging delivery is authorised.

Do not create dummy production credentials or silently provision infrastructure to make the feature appear live.
