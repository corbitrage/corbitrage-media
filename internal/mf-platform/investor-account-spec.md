# Investor account and saved workspace — implementation specification

Status: pre-production implementation slice. No D1 database has been provisioned or migrated; no Meta WhatsApp Business Platform account, OTP template, access token or secret is configured; no endpoint is deployed.

## User journey
1. Anyone may browse the public scheme catalogue, NAV data, calculators and educational pages without an account.
2. A save action opens a compact mobile-number sign-in panel. The user chooses WhatsApp as the verification channel and is told that a one-time code will be sent only to verify the number.
3. User enters the OTP received in the Corbitrage WhatsApp business chat and receives a secure signed-in session.
4. Signed-in users can save schemes, comparisons, goals and notes to their own workspace.
5. Ask for profile details progressively, only when a feature genuinely needs them. No PAN, Aadhaar, bank account, KYC document or password in account creation.

## WhatsApp delivery architecture
- Preferred initial channel: Meta WhatsApp Business Platform Cloud API, called directly from a Cloudflare Worker/Pages Function. Do not use unofficial WhatsApp Web automation, personal WhatsApp accounts, browser session scraping or a manually operated inbox as the OTP transport.
- Use a Meta-approved AUTHENTICATION message template with the required OTP button (COPY_CODE is the simplest web flow). Do not send OTPs as free-form text or marketing/utility templates.
- Complete Meta Business Portfolio verification, create or connect a WhatsApp Business Account (WABA), register a dedicated Corbitrage business phone number for Cloud API, configure a permanent system-user access token with minimum permissions, and submit the authentication template for approval.
- A phone number already used in WhatsApp Business App may require migration or an eligible coexistence setup. Confirm number eligibility before registering; do not disrupt the existing customer-support number.
- Request the user's explicit choice to receive the login code through WhatsApp. Authentication consent is not marketing consent.
- Keep SMS as a later fallback channel only after a separate DLT-compliant provider is selected and configured. Do not silently switch channels.
- Validate WhatsApp delivery status via signed Meta webhooks. Do not treat an API-accepted message as delivered.
- Keep Meta access tokens and app secrets in Cloudflare secrets, never in browser code, source control, logs or CRM fields.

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
- POST /api/auth/otp/request — validate same-origin request, normalise phone, require explicit WhatsApp-channel selection, rate-limit, create challenge, call Meta Cloud API authentication template and return a generic accepted response.
- POST /api/auth/otp/verify — validate challenge and code, enforce attempt/expiry/one-time rules, create account if needed, issue session cookie.
- POST /api/auth/logout — revoke current session and clear cookie.
- GET /api/auth/session — return minimal authenticated state; never return token.
- GET/POST/DELETE /api/workspace/items — list/create/delete only the current session owner's saved items.
- Meta delivery webhook — verify Meta signature, map provider message ID to challenge and update delivery status; never accept OTP values from webhook payloads.
- No route may be enabled until isolated staging D1, OTP HMAC secret, Meta app/WABA/phone-number IDs, access token, approved template, webhook verification secret and staging origin allow-list are configured.

## Required Cloudflare bindings / secrets (staging only)
- D1 binding: DB (isolated staging database; never reuse production D1).
- Secret: OTP_HMAC_SECRET (random, at least 32 bytes).
- Secrets: META_WHATSAPP_ACCESS_TOKEN, META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN.
- Non-secret configuration: META_GRAPH_API_VERSION, META_WABA_ID, META_PHONE_NUMBER_ID, META_OTP_TEMPLATE_NAME, META_OTP_TEMPLATE_LANGUAGE and AUTH_ORIGIN_ALLOWLIST.
- Feature flag: WHATSAPP_OTP_ENABLED=false until template approval, webhook validation and end-to-end staging tests pass.
- No secrets in source control, client JavaScript, build logs or issue comments.

## Operational and compliance gates
- Complete Meta business verification and WhatsApp onboarding; verify number ownership and ensure the selected sender number is not taken away from the current support workflow.
- Approve the authentication template and verify supported recipient/device behaviour. COPY_CODE is the initial website-friendly choice.
- Review privacy notice, purpose limitation, retention schedule, grievance/contact route and consent wording under applicable Indian law.
- Keep authentication verification separate from marketing consent. Sign-in must not silently subscribe users to promotions.
- No behavioural tracking for account creation; only necessary security logs with defined retention.
- Complete security review, abuse/rate-limit tests, session isolation tests, deletion tests and staging UAT before enabling.
- This account feature is not an investment recommendation or transaction facility. The existing human-review and distribution compliance gates remain unchanged.

## Current completion boundary
The migration and this specification are source-controlled proposals only. They do not create a database, send an OTP, store a customer's personal data, or alter the live website. Meta onboarding and template approval remain to be completed by an authorised Corbitrage business administrator. Production deployment, DNS, production D1, lead webhook, Make scenario 8646802, scheduled social posts and connected accounts remain untouched.
