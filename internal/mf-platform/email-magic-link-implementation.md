# Passwordless email magic-link implementation

Status: source-only authentication foundation. Zoho CPaaS domain/sender setup is reported complete, but account validation is pending and Agent `agent_1` remains paused. The provider adapter is implemented; no email is sent, no customer data is processed, no D1 database is created or changed, and no route is enabled.

## Agreed customer experience
- Anonymous browsing of the public website and mutual-fund directory remains available.
- Ask for sign-in only when a visitor saves a scheme, comparison, goal, note or opens a personal workspace.
- The visitor enters an email address and follows a one-time sign-in link. No password and no OTP entry.
- Transactional delivery provider: Zoho CPaaS email channel (formerly ZeptoMail).
- Sender identity: `login@corbitrage.com`, reported configured against verified `corbitrage.com`.
- Existing Zoho Mail mailbox hosting and MX records must remain unchanged.
- WhatsApp remains available for support and service communication; it is not used for login in this initial release.

## Zoho CPaaS integration and account status
- Backend adapter: `functions/lib/zeptomail.mjs`. It sends only transactional sign-in messages and must only be called server-side.
- Adapter tests: `functions/lib/zeptomail.test.mjs`.
- The CPaaS console displayed API host `cpaas.zoho.in` and REST endpoint `https://cpaas.zoho.in/v1.1/email`. Reconfirm before staging configuration.
- The API token is the Agent-specific Send Mail token and must be stored as a Cloudflare staging secret; never put it in source, browser code, chat or logs.
- Sender identity and domain were shown as configured/verified in the user's console. Account validation remains pending (Zoho estimates 2–3 business days from KYC submission), and the Agent is paused. Do not attempt delivery until Zoho approves the account and the Agent can be activated.
- Expected staging configuration after approval:
  - Secret: `ZEPTOMAIL_SEND_MAIL_TOKEN`
  - Configuration: `ZOHO_CPAAS_EMAIL_API_URL=https://cpaas.zoho.in/v1.1/email`
  - Variable: `ZEPTOMAIL_FROM_ADDRESS=login@corbitrage.com`
  - Variable: `ZEPTOMAIL_FROM_NAME=Corbitrage`
- The adapter deliberately does not send until these values are configured and called by a future server-side auth route.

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

## Source files and schema reference
- `functions/lib/email-auth.mjs`: provider-independent normalization, secure token/hash, expiry, cookie and origin primitives.
- `functions/lib/email-auth.test.mjs`: unit-test source for security primitives; execution has not been verified in a repository runtime.
- `functions/lib/zeptomail.mjs`: Zoho CPaaS transactional email adapter.
- `functions/lib/zeptomail.test.mjs`: adapter test source; execution has not been verified in a repository runtime.
- `internal/mf-platform/sql/investor-auth-staging-reference.sql`: non-applied D1 schema reference for users, challenges, hashed sessions, rate limits and owner-scoped workspace items. This is not an applied migration.
- Authentication route handlers and persistence operations are not yet wired; no endpoint is live.

## Remaining implementation and staging gates
1. Zoho CPaaS account approval and Agent activation.
2. Separate staging D1 provisioning and explicit approval to apply the reviewed schema reference. Never reuse production D1.
3. Implement POST `/api/auth/link/request`, GET `/api/auth/link/verify`, GET `/api/auth/session`, POST `/api/auth/logout`, and owner-scoped workspace routes.
4. Configure staging-only secrets and origin allow-list directly in Cloudflare; never share secrets in chat or commit them.
5. Test link expiry, one-time use, replay, rate limits, origin checks, account enumeration resistance, session rotation/revocation, owner isolation and deletion.
6. Complete privacy notice, retention/deletion policy, security review and staging UAT before enabling the feature.

## Explicit exclusions
No production deployment, DNS changes, MX changes, live email sends, D1 provisioning/migration, secrets, lead webhook/Make scenario, WhatsApp account, social accounts or scheduled posts are changed by this source-only work. No automatic merge to main or production release.
