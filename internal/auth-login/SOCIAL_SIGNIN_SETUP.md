# Social sign-in setup and release gates

## Implemented on this branch

- Optional sign-in page: `/login.html`.
- Google OpenID Connect authorization-code flow with state, nonce, PKCE S256, JWKS signature verification, issuer/audience/expiry checks, and verified-email requirement.
- Facebook Login authorization-code flow with one-time state, server-side token exchange, Meta token-debug validation, and profile subject matching.
- Opaque server-side sessions; only SHA-256 token hashes are stored. Session cookie is Secure, HttpOnly, SameSite=Lax, Path=/, and uses the __Host- prefix.
- Dedicated auth-only D1 schema; no PAN, Aadhaar, KYC, bank, holdings, portfolio or transaction fields.
- Meta email is treated as unverified. It is never used to automatically link a Facebook identity to an existing account. A later verified-email step is needed before account recovery or email-based linking.
- Auth is fail-closed unless `AUTH_LOGIN_ENABLED=true`.

## Email magic-link configuration (Zoho CPaaS)

Zoho CPaaS approval has been received, but sending is not ready until credits are purchased and an Agent/sender are configured.

Zoho prerequisites:
- Purchase transactional email credits; 1 credit covers 10,000 emails and is valid for 6 months.
- Add and verify `corbitrage.com` as a sending domain in Zoho CPaaS, including the DNS records Zoho provides. Do not alter existing Zoho Mail MX records.
- Create a dedicated Agent for Corbitrage website authentication.
- In that Agent's SMTP/API tab, generate its email API key.
- Confirm `login@corbitrage.com` is an approved sender address (or use another verified Corbitrage sender).
- Do not enable marketing, promotional, bulk, newsletter or campaign sending. Do not enable click tracking or link rewriting for authentication messages.

Zoho's documented send endpoint is `POST https://cpaas.zoho.com/v1.1/email` with `Authorization: Zoho-enczapikey <agent-api-key>`. The implementation sends a single recipient per request and uses the documented `from`, `to`, `subject` and `htmlbody` fields.

## Required Cloudflare Pages configuration

Do not set these in production as part of this work. First create a dedicated staging D1 database and review the migration.

D1 binding:
- Binding name: `AUTH_DB`
- Database: dedicated authentication-only staging database (not lead, MF NAV, or other application data).

Non-secret variables:
- `AUTH_LOGIN_ENABLED=false` (keep false until approved)
- `AUTH_BASE_URL=https://<staging-host>` (must be the exact HTTPS origin, no path)
- `FACEBOOK_GRAPH_VERSION=<currently-supported-version>`
- `ZOHO_CPAAS_FROM_EMAIL=login@corbitrage.com` (only after sender verification)
- Optional `ZOHO_CPAAS_FROM_NAME=Corbitrage`

Secrets (set outside Git):
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `FACEBOOK_APP_ID`
- `FACEBOOK_APP_SECRET`\n- `ZOHO_CPAAS_API_KEY` (dedicated Agent API key; secret, never commit)

Do not commit credentials or put them in browser JavaScript.

## OAuth console configuration

Google Cloud Console:
- Create a Web application OAuth client.
- Add the exact staging origin as an authorised JavaScript origin only if required by the console.
- Add the exact redirect URI: `https://<staging-host>/api/auth/google/callback`.
- Request only `openid email`; this implementation does not need Google profile access.

Meta for Developers:
- Create a Facebook Login app and enable the Web platform.
- Set the exact valid OAuth redirect URI: `https://<staging-host>/api/auth/facebook/callback`.
- Configure the app's privacy policy, data deletion instructions/contact, and allowed domains.
- Complete Meta app review / business verification requirements applicable to the requested permissions and intended audience.
- Set the Graph API version to a version supported by the app at deployment time.

Email magic-link behaviour:
- 10-minute expiry, single use, and SHA-256 token hashes only.\n- The email link opens a confirmation page; the token is consumed only after the user submits the confirmation form, reducing accidental consumption by email-security link scanners.
- Generic success response to avoid revealing whether an account exists.
- Per-email and per-IP request throttling.
- Email link tokens are not logged or stored in plaintext.
- Sending errors remove the token and return a generic temporary-unavailable response.
- Email login can link to a pre-existing account only after the user proves control of the same email address using the magic link.

## Apply the migration only to staging

After the staging database has been created and approved, apply:
`internal/auth-login/0001_auth_schema.sql`

Do not apply to production without a separate explicit approval and migration review.

## Important limitations before launch

- The current source is not deployed and no OAuth provider credentials or D1 binding have been configured.
- Email magic-link source is implemented, but it has not been tested against the live Zoho CPaaS account. Credit purchase, verified sending domain, Agent API key, sender verification, staging configuration and an authorised delivery test remain prerequisites.
- Facebook does not provide a dependable verified-email claim through this flow. Facebook accounts without a verified email can sign in but cannot be auto-linked by email. Add a separate email verification/recovery flow before offering account recovery.
- Apple sign-in is not implemented. Add only after the first two providers pass staging review.
- Add automated tests for OAuth state expiry/replay, Google JWT signature and claims, Facebook token validation, duplicate-email linking, session expiry/revocation, cookie flags, origin enforcement, and disabled-mode behaviour before staging enablement.
- Do not store provider access tokens or use them to access user data after sign-in.

## Release sequence

1. Review source and apply static/security tests.
2. Create isolated staging D1 and bind it as `AUTH_DB`.
3. Create provider apps and configure staging-only redirect URIs.
4. Add staging variables/secrets; keep `AUTH_LOGIN_ENABLED=false`.
5. Deploy only the isolated branch to a staging preview and test with test accounts.
6. Enable the flag in staging only after tests and review pass.
7. Obtain separate approval before production merge, production D1 provisioning, production secrets, or enabling the production flag.
