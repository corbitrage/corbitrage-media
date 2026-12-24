# Passwordless email magic-link implementation

Status: source-only authentication foundation. No email is sent, no customer data is processed, no D1 database is created or changed, and no route is enabled.

## Agreed customer experience
- Anonymous browsing of the public website and mutual-fund directory remains available.
- Ask for sign-in only when a visitor saves a scheme, comparison, goal, note or opens a personal workspace.
- The visitor enters an email address and follows a one-time sign-in link. No password and no OTP entry.
- Use the existing Zoho-hosted company email domain for the sender identity, but deliver through a separate transactional-email service.
- WhatsApp remains available for support and service communication; it is not used for login in this initial release.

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
- API route handlers and provider adapter are intentionally not enabled or wired until the email vendor and isolated staging persistence contract are approved.

## Required before route implementation / staging UAT
1. Select a transactional email provider and verify sender-domain ownership using its DNS records. Do not change existing Zoho Mail MX records.
2. Provision a separate staging D1 database and approve a dedicated email-auth migration; do not reuse or alter production D1.
3. Implement provider adapter and endpoints: POST /api/auth/link/request, GET /api/auth/link/verify, GET /api/auth/session, POST /api/auth/logout.
4. Configure secrets and non-secret allow-list values only in the staging environment; never commit secrets.
5. Test link expiry, one-time use, replay, rate limits, origin checks, account enumeration resistance, session rotation/revocation, isolation and deletion.
6. Complete privacy notice and security/compliance review before UAT.

## Explicit exclusions
- No production deployment, DNS changes, MX changes, live email sends, D1 provisioning/migration, secrets, lead webhook/Make scenario, WhatsApp account, social accounts or scheduled posts are changed by this source-only work.
- No automatic merge to main or production release.
