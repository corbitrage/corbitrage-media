# Passwordless email magic-link implementation

Status: source-only authentication foundation. Zoho CPaaS (formerly ZeptoMail) adapter is implemented, but no email is sent, no customer data is processed, no D1 database is created or changed, and no route is enabled.

## Agreed customer experience
- Anonymous browsing of the public website and mutual-fund directory remains available.
- Ask for sign-in only when a visitor saves a scheme, comparison, goal, note or opens a personal workspace.
- The visitor enters an email address and follows a one-time sign-in link. No password and no OTP entry.
- Transactional delivery provider: Zoho CPaaS email channel (formerly ZeptoMail).
- Sender identity planned: login@corbitrage.com, subject to domain/sender verification in the CPaaS console.
- Existing Zoho Mail mailbox hosting and MX records must remain unchanged.
- WhatsApp remains available for support and service communication; it is not used for login in this initial release.

## Zoho CPaaS integration
- Backend adapter: functions/lib/zeptomail.mjs. It sends only transactional sign-in messages via the Zoho CPaaS email API.
- Adapter tests: functions/lib/zeptomail.test.mjs.
- API token is the Agent-specific Send Mail token and must be stored as a Cloudflare secret; never put it in source, browser code, CRM fields or logs.
- Configuration expected in the isolated staging Worker/Pages environment:
  - Secret: ZEPTOMAIL_SEND_MAIL_TOKEN
  - Secret/config: ZOHO_CPAAS_EMAIL_API_URL (use the API host for the Zoho data centre where the CPaaS account is provisioned; do not assume .com if the account is hosted elsewhere)
  - Variable: ZEPTOMAIL_FROM_ADDRESS (verified sender address)
  - Variable: ZEPTOMAIL_FROM_NAME (Corbitrage)
- The adapter deliberately does not send until these values are configured and called by a future server-side auth route.
- Current official Zoho product branding is Zoho CPaaS; the transactional email channel retains ZeptoMail's sending infrastructure and tokens. See Zoho's [transactional email API documentation](https://www.zoho.com/cpaas/transactional-email.html) and [domain verification guide](https://www.zoho.com/zeptomail/help/domains.html).

## Security contract
- Normalize email by trimming and lowercasing; verify mailbox ownership only after link completion.
- Generate 32 random bytes using Web Crypto; send the raw token only in the email and store only its SHA-256 digest.
- Link lifetime: 10 minutes; one-time use; invalidate older unconsumed links for the same normalized email and purpose.
- Generic request response to prevent account enumeration.
- Rate limits: maximum 3 link requests per 15 minutes per email digest and 10 per hour per IP digest; resend cooldown 60 seconds.
- Never log raw email addresses, magic-link tokens, session tokens, request bodies or provider secrets.
- Session: at least 256 bits entropy; store only SHA-256 digest; Secure, HttpOnly, SameSite=Lax, Path=/, host-only cookie; 30-day absolute expiry; revoke server-side on logout.
- Enforce exact same-origin checks against an explicit staging-origin allow-list for state-changing requests. No wildcard CORS.
- Derive account identity from the verified session only; never accept user_id from browser input. Scope every private read/write/delete to that account.
- Authentication consent is separate from marketing consent. Sign-in does not subscribe the user to promotions.
- No PAN, Aadhaar, bank details or KYC documents at registration.

## Source files
- functions/lib/email-auth.mjs: provider-independent normalization, secure token/hash, expiry, cookie and origin primitives.
- functions/lib/email-auth.test.mjs: unit tests for the security primitives.
- functions/lib/zeptomail.mjs: Zoho CPaaS transactional email adapter.
- functions/lib/zeptomail.test.mjs: adapter tests.
- Auth route handlers and provider adapter invocation are not yet wired; no endpoint is live.

## Required before route implementation / staging UAT
1. An authorised Corbitrage administrator must open Zoho CPaaS, create/select a dedicated transactional Agent, verify the sending domain and sender address, and generate that Agent's Send Mail token.
2. Add the domain's required DKIM TXT and CNAME verification records in DNS only after reviewing the exact records in CPaaS. Do not change existing Zoho Mail MX records or SPF records without checking the current DNS configuration.
3. Confirm the CPaaS data-centre API hostname for the account.
4. Provision a separate staging D1 database and approve a dedicated email-auth migration; do not reuse or alter production D1.
5. Implement endpoints: POST /api/auth/link/request, GET /api/auth/link/verify, GET /api/auth/session, POST /api/auth/logout.
6. Configure secrets and non-secret allow-list values only in the staging environment; never commit secrets.
7. Test link expiry, one-time use, replay, rate limits, origin checks, account enumeration resistance, session rotation/revocation, isolation and deletion.
8. Complete privacy notice and security/compliance review before UAT.

## Explicit exclusions
- No production deployment, DNS changes, MX changes, live email sends, D1 provisioning/migration, secrets, lead webhook/Make scenario, WhatsApp account, social accounts or scheduled posts are changed by this source-only work.
- No automatic merge to main or production release.
