> **Revision (auth-login-fixes):** Nothing removed. Added: browser-bound state cookie (login CSRF), user rows get an email only if the provider verified it and unverified provider emails live only on `auth_identities.provider_email` (pre-hijack fix), live-state cap + expiry purge, callback failures redirect to `/login.html?error=1`, `noindex`. Facebook stays but is inert until its variables/secrets exist. Tests: `node --test internal/auth-login/auth.test.mjs` (Node 22+).

# Social sign-in setup and release gates

## Implemented on this branch

- Optional sign-in page: `/login.html`.
- Google OpenID Connect authorization-code flow with state, nonce, PKCE S256, JWKS signature verification, issuer/audience/expiry checks, and verified-email requirement.
- Facebook Login authorization-code flow with one-time state, server-side token exchange, Meta token-debug validation, and profile subject matching.
- Opaque server-side sessions; only SHA-256 token hashes are stored. Session cookie is Secure, HttpOnly, SameSite=Lax, Path=/, and uses the __Host- prefix.
- Dedicated auth-only D1 schema; no PAN, Aadhaar, KYC, bank, holdings, portfolio or transaction fields.
- Meta email is treated as unverified. It is never used to automatically link a Facebook identity to an existing account. A later verified-email step is needed before account recovery or email-based linking.
- Auth is fail-closed unless `AUTH_LOGIN_ENABLED=true`.

## Required Cloudflare Pages configuration

Do not set these in production as part of this work. First create a dedicated staging D1 database and review the migration.

D1 binding:
- Binding name: `AUTH_DB`
- Database: dedicated authentication-only staging database (not lead, MF NAV, or other application data).

Non-secret variables:
- `AUTH_LOGIN_ENABLED=false` (keep false until approved)
- `AUTH_BASE_URL=https://<staging-host>` (must be the exact HTTPS origin, no path)
- `FACEBOOK_GRAPH_VERSION=<currently-supported-version>`

Secrets (set outside Git):
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `FACEBOOK_APP_ID`
- `FACEBOOK_APP_SECRET`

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

## Apply the migration only to staging

After the staging database has been created and approved, apply:
`internal/auth-login/0001_auth_schema.sql`

Do not apply to production without a separate explicit approval and migration review.

## Important limitations before launch

- The current source is not deployed and no OAuth provider credentials or D1 binding have been configured.
- Email magic-link delivery is not implemented in this commit series; Zoho CPaaS approval and a separate delivery test remain prerequisites.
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

## Profile (name and photo)

- Google scope is now `openid email profile`. Add `.../auth/userinfo.profile` under Google Auth Platform -> Data access (non-sensitive, no verification review).
- Stored on `auth_users`: `name` (max 100 chars, `<>`/control characters stripped) and `picture_url` (an https `*.googleusercontent.com` link only; the image itself is never copied). Refreshed on every sign-in.
- Existing staging database: run `0002_profile_columns.sql` once. New databases get the columns from `0001`.
- `/account.html` shows the profile, Sign out and **Delete my account** (`POST /api/auth/delete` removes sessions, identities and the user). A header chip (`assets/js/auth-chip.js`) appears only for signed-in visitors and is invisible when sign-in is disabled.
- Privacy Policy wording still to be added by the founder/adviser (suggested): "If you choose to sign in with Google or Facebook, we receive your name, email address and profile photo link from that provider. We use them only to show and maintain your optional website account, not for marketing, and we do not collect PAN, bank, KYC or transaction data through this account. You can delete your account at any time from My account or by writing to help@corbitrage.com."


### Optional phone number profile field
The optional phone field is collected after sign-in on the account page. Apply
`0001_auth_schema.sql` to a fresh dedicated authentication database, then
`0003_phone_profile.sql`. The current `0001` already contains the name and
picture columns, so do not apply the legacy `0002_profile_columns.sql` to a
database created from this current schema. A phone number is stored only after
explicit consent and is always marked unverified; no SMS, OTP, WhatsApp, or
account-recovery use is enabled by this change. The API accepts E.164 numbers.
