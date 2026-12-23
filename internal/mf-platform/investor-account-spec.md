# Investor account and saved workspace — implementation specification

Status: pre-production implementation slice. No D1 database has been provisioned or migrated; no OTP/SMS provider is configured; no secrets are stored; no endpoint is deployed.

## User journey
1. Anyone may browse the public scheme catalogue, NAV data, calculators and educational pages without an account.
2. A save action opens a compact mobile-number sign-in panel. The copy explains that an OTP is sent only to verify the number and create/retrieve the account.
3. User requests an OTP, enters it, and receives a secure signed-in session.
4. Signed-in users can save schemes, comparisons, goals and notes to their own workspace.
5. Ask for profile details progressively, only when a feature genuinely needs them. No PAN, Aadhaar, bank account, KYC document or password in account creation.

## Authentication controls
- Accept Indian mobile numbers only initially; canonicalise to E.164 (+91XXXXXXXXXX).
- OTP: cryptographically random six digits, 5-minute expiry, maximum 5 verification attempts, one-time use.
- Never store a plaintext OTP. Store an HMAC-SHA-256 digest using a server-only secret and constant-time compare.
- Rate limit by a keyed phone hash and IP hash: proposed starting limits are 3 sends per 15 minutes per phone and 10 per hour per IP; resend cooldown 60 seconds. Return generic responses that do not reveal whether a number already has an account.
- Invalidate prior unconsumed challenges for the same phone and purpose when a new OTP is issued.
- Do not log OTPs, raw phone numbers, session tokens, request bodies or authentication secrets.
- Generate at least 256 bits of session entropy; store only a SHA-256 token hash in D1. Set cookie Secure, HttpOnly, SameSite=Lax, Path=/; use a 30-day absolute expiry and rotate after successful OTP verification.
- Enforce Origin/CSRF checks for state-changing browser requests. Same-origin only; no wildcard CORS.
- Every private query must derive user_id from the verified server session. Never accept user_id from browser payloads. Scope every read/write/delete by that user_id.
- On sign-out, revoke the server-side session. On account closure, revoke all sessions and delete/anonymise workspace data under the approved retention policy.
- Use generic error messages and no account-enumeration responses.

## API contract (Cloudflare Pages Functions / Workers)
- POST /api/auth/otp/request — validate same-origin request, normalise phone, rate-limit, create challenge, call configured SMS adapter, return generic accepted response.
- POST /api/auth/otp/verify — validate challenge and code, enforce attempt/expiry/one-time rules, create account if needed, issue session cookie.
- POST /api/auth/logout — revoke current session and clear cookie.
- GET /api/auth/session — return minimal authenticated state; never return token.
- GET/POST/DELETE /api/workspace/items — list/create/delete only the current session owner's saved items.
- No route may be enabled until DB binding, OTP HMAC secret, SMS provider credentials and staging origin allow-list are configured.

## Required Cloudflare bindings / secrets (staging only)
- D1 binding: DB (isolated staging database; never reuse production D1).
- Secret: OTP_HMAC_SECRET (random, at least 32 bytes).
- SMS adapter credentials: provider-specific secret and sender identity, selected after confirming an SMS provider and Indian DLT/template registration.
- Configuration: AUTH_ORIGIN_ALLOWLIST, OTP_SEND_ENABLED=false by default until provider smoke tests pass.
- No secrets in source control, client JavaScript, build logs or issue comments.

## Operational and compliance gates
- Confirm SMS provider, Indian DLT principal/entity registration, sender ID and approved OTP template before sending real messages.
- Review privacy notice, purpose limitation, retention schedule, grievance/contact route and consent wording under applicable Indian law.
- Keep authentication verification separate from marketing consent. Sign-in must not silently subscribe users to promotions.
- No behavioural tracking for account creation; only necessary security logs with defined retention.
- Complete security review, abuse/rate-limit tests, session isolation tests, deletion tests and staging UAT before enabling.
- This account feature is not an investment recommendation or transaction facility. The existing human-review and distribution compliance gates remain unchanged.

## Current completion boundary
The migration and this specification are source-controlled only. They do not create a database, send an OTP, store a customer's personal data, or alter the live website. Production deployment, DNS, production D1, lead webhook, Make scenario 8646802, scheduled social posts and connected accounts remain untouched.
