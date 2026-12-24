# Investor account and saved workspace — implementation specification

Status: source-only passwordless email foundation. No email is sent, no D1 database is provisioned or changed, and no authentication route is enabled.

## User journey
1. Anyone may browse the public scheme catalogue, NAV data, calculators and educational pages without an account.
2. A save action or personal-workspace action asks for an email address.
3. The user receives a one-time sign-in link and clicks it to establish a session. No password or OTP entry.
4. Signed-in users can save schemes, comparisons, goals and notes to their own workspace.
5. Ask for profile details progressively, only when a feature genuinely needs them. No PAN, Aadhaar, bank account, KYC document or password during account creation.

## Email delivery architecture
- Use a dedicated transactional-email provider for sign-in messages, with a Corbitrage sender identity on the existing Zoho-hosted domain (for example login@corbitrage.com).
- Zoho Mail mailbox hosting is separate from transactional email delivery. Do not assume the mailbox itself is an API sender.
- Verify a dedicated sender identity/subdomain with the chosen provider. Do not replace or alter existing Zoho Mail MX records.
- Provider selection and DNS verification remain pending. No provider endpoint, API key, sending domain or sender address is configured.
- WhatsApp remains available for support and service communication; it is not used for login in this initial release.
- Never use unofficial WhatsApp Web automation or send login links through an unauthorised channel.

## Authentication controls
- Normalize email by trimming and lowercasing; verify mailbox ownership only after link completion.
- Magic-link token: 32 cryptographically random bytes, 10-minute expiry, maximum one use. Store only SHA-256 token digest; send raw token only in the email.
- Invalidate prior unconsumed links for the same normalized email and purpose when a new link is issued.
- Rate limits: 3 requests per 15 minutes per email digest and 10 per hour per IP digest; 60-second resend cooldown. Return a generic response that does not reveal whether an address has an account.
- Never log raw email addresses, magic-link tokens, session tokens, request bodies or provider secrets.
- Generate at least 256 bits of session entropy; store only a SHA-256 token hash in isolated staging persistence. Set cookie Secure, HttpOnly, SameSite=Lax, Path=/ and host-only; use a 30-day absolute expiry and rotate after successful verification.
- Enforce exact Origin/CSRF checks for state-changing browser requests. Same-origin only; no wildcard CORS.
- Every private query must derive user_id from the verified server session. Never accept user_id from browser payloads. Scope every read/write/delete by that user_id.
- On sign-out, revoke the server-side session. On account closure, revoke all sessions and delete/anonymise workspace data under the approved retention policy.
- Authentication consent is separate from marketing consent. Sign-in must not silently subscribe users to promotions.

## API contract (Cloudflare Pages Functions / Workers)
- POST /api/auth/link/request — validate same-origin request, normalize email, rate-limit, create one-time challenge, call the approved transactional email adapter and return a generic accepted response.
- GET /api/auth/link/verify — validate challenge digest, expiry and one-time use; create account if needed; issue session cookie; redirect only to an allow-listed same-origin destination.
- POST /api/auth/logout — revoke current session and clear cookie.
- GET /api/auth/session — return minimal authenticated state; never return token.
- GET/POST/DELETE /api/workspace/items — list/create/delete only the current session owner's saved items.
- No route may be enabled until isolated staging D1, email challenge/session persistence, email provider, sender-domain verification, provider secret and staging origin allow-list are configured.

## Required Cloudflare bindings / secrets (staging only)
- D1 binding: DB (isolated staging database; never reuse production D1).
- Secret: AUTH_TOKEN_PEPPER (random, at least 32 bytes, if used for keyed digests/rate-limit identifiers).
- Transactional email provider API key stored as a Cloudflare secret.
- Non-secret configuration: provider endpoint/adapter settings, verified sender identity and AUTH_ORIGIN_ALLOWLIST.
- Feature flag: EMAIL_MAGIC_LINK_ENABLED=false until sender verification, persistence, security tests and end-to-end staging tests pass.
- No secrets in source control, client JavaScript, build logs or CRM fields.

## Operational and compliance gates
- Select a transactional email provider and verify sender-domain ownership. Preserve Zoho Mail MX and existing mail flow.
- Approve privacy notice, consent wording, retention/deletion policy and security controls under applicable Indian law.
- Complete security review, abuse/rate-limit tests, session isolation tests, deletion tests and staging UAT before enabling.
- This account feature is not an investment recommendation or transaction facility. Existing human-review and distribution compliance gates remain unchanged.

## Current completion boundary
Provider-independent email-auth primitives and tests are source-controlled. API routes and provider adapter are not yet wired; no email has been sent, no customer personal data has been processed, and no database has been provisioned or changed. Provider selection, staging persistence and sender verification remain pending. Production deployment, DNS, Zoho Mail MX, production D1, lead webhook, Make scenario 8646802, scheduled social posts and connected accounts remain untouched.
