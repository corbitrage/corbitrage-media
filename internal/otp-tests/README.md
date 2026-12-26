# WhatsApp OTP login (prototype, OFF by default)
Endpoints: POST /api/otp/request {phone, consent:true}, POST /api/otp/verify {phone, code}, GET /api/otp/session.
Test: `node --test internal/otp-tests/otp.test.mjs` (8 tests, offline).
To enable later (Cloudflare Pages settings, never in git): bind KV namespace OTP_KV; secrets OTP_PEPPER, SESSION_SECRET (32+ random chars each), WA_TOKEN; vars WA_PHONE_ID, WA_TEMPLATE (approved Authentication template with copy-code button), WA_LANG; then OTP_ENABLED="true". OTP_MODE="dry" validates and rate-limits without sending.
Limits: OTP 5 min, 5 wrong tries, 3 codes/hour/number, 10/hour/IP, session 7 days. KV free plan allows ~1,000 writes/day (about 3 per code request), so ~300 requests/day.
Not yet built: UI, Turnstile, privacy-policy text for phone numbers (DPDP), saved-data store. Do not store investor data (PAN, bank, CAN) here.
