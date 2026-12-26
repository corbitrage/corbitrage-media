# Corbitrage optional website account authentication

Status: source implementation committed on isolated branch; not deployed or enabled.

Repository: `corbitrage/corbitrage-media`
Branch: `auth-login`
Base: `main`

## Objective

Allow a visitor to create or access a basic Corbitrage website account using:
1. Google sign-in (OpenID Connect).
2. Facebook Login (Meta OAuth).
3. Email magic link using Zoho CPaaS transactional email.
4. Apple sign-in as a later provider, after the first two providers pass staging review.

Anonymous browsing remains available. A provider login is not investor KYC, does not open a mutual fund account, and does not authorise transactions.

## Implemented source on this branch

- `website/login.html`: optional sign-in/create-account page with Google and Facebook buttons.
- `functions/api/auth/[[path]].js`: gated Cloudflare Pages Function routes for Google, Facebook, email magic links, session status, and logout.
- `internal/auth-login/0001_auth_schema.sql`: dedicated auth-only D1 schema, including single-use magic-link tokens and rate-limit counters.
- `internal/auth-login/SOCIAL_SIGNIN_SETUP.md`: staging configuration, provider-console setup, and release gates.

Google uses authorization code + PKCE S256, random state and nonce, server-side token exchange, JWKS signature validation, issuer/audience/expiry checks, and verified-email enforcement.

Facebook uses server-side code exchange, Meta token-debug validation, and a server-side profile subject check. Facebook email is treated as unverified; it is never used to automatically link identities. Email verification/recovery must be added separately.

Sessions use opaque random tokens; only token hashes are stored. Cookies are Secure, HttpOnly, SameSite=Lax, Path=/, and __Host-prefixed. Provider access tokens are not retained.

## Hard safety boundaries

- `AUTH_LOGIN_ENABLED` must remain false/absent by default. Routes fail closed otherwise.
- Source-only on this branch. No merge, deployment, Cloudflare binding/secret change, DNS change, database provisioning or live email send has been performed.
- Do not alter `main`, production website behaviour, existing lead endpoint, CORS/consent/honeypot protections, Make scenario 8646802, Zoho Mail/MX, social accounts/posts or WhatsApp number.
- Do not use WhatsApp OTP or WhatsApp as a login factor.
- Do not store investor profile, PAN, Aadhaar, KYC documents, bank details, holdings, portfolio, transactions or financial-planning data.
- Authentication records are limited to internal user ID, provider identity subject, optional email and verification status, token hashes, timestamps and security metadata.
- Never store raw OAuth/session tokens or secrets in logs or database.

## Required staging configuration

- Dedicated staging D1 database bound as `AUTH_DB`.
- `AUTH_LOGIN_ENABLED=false` until review is complete.
- `AUTH_BASE_URL` set to the exact HTTPS staging origin.
- `FACEBOOK_GRAPH_VERSION` set to a currently supported Meta Graph API version.
- Google OAuth client ID/secret and exact staging callback.
- Facebook App ID/secret and exact staging callback.
- Secrets configured outside GitHub; no credentials committed.

Zoho CPaaS transactional email is not yet configured for this authentication flow. Email magic-link delivery remains out of scope until the account review is approved and a staging delivery test is separately authorised.

## Required tests before staging enablement

1. Disabled/absent feature flag fails closed; anonymous pages and existing lead form remain unchanged.
2. Google valid login succeeds; wrong signature, audience, issuer, nonce, state, redirect URI, expired token and replay fail.
3. Facebook invalid/expired/wrong-app token and subject mismatch fail.
4. OAuth state expires and is single-use.
5. Unverified Facebook email cannot link to an existing account.
6. Verified Google email can link only to the matching existing account under the reviewed linking policy.
7. Session expiry, logout revocation, cookie flags, and cross-origin logout rejection pass.
8. No raw token, credential, access token, or session secret appears in logs.
9. No investor/financial/KYC fields or tables are introduced.
10. No production files, bindings, secrets, DNS, deployment settings, WhatsApp settings or existing lead safeguards are changed.

## Release sequence

1. Review source and add automated security tests.
2. Create and approve a dedicated staging D1 database; apply the migration there only.
3. Create Google and Meta provider apps with staging-only callback URLs. Configure a dedicated Zoho CPaaS Agent and verified sender for transactional login emails.
4. Configure staging bindings and secrets; leave the feature flag off.
5. Deploy only to a staging preview, test with dedicated test accounts, and complete security review.
6. Enable staging only after explicit approval.
7. Obtain separate explicit approval before any production merge, production database, production secrets, DNS/deployment change, or production enablement.
