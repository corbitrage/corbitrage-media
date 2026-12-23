# Corbitrage Mutual Fund Platform — Foundation

Status: isolated implementation branch; not merged into production.

## Scope and regulatory guardrails
- Public factual mutual-fund explorer for scheme discovery and published NAV information.
- Public directory coverage does not imply AMC empanelment or distribution authorisation.
- Corbitrage Private Limited is an AMFI-registered Mutual Fund Distributor, ARN-336411; it is not a SEBI-registered Investment Adviser.
- Do not infer Regular/Direct plan, scheme status, investability, suitability or empanelment from a scheme name.
- Only independently verified and currently empanelled/authorised Regular Plans may enter a distribution shortlist.
- No transaction execution or custody is part of the public explorer.

## Investor account foundation
- Anonymous public browsing remains the default.
- Account creation is triggered only when a user saves research or opens a personal workspace.
- Initial sign-in channel: WhatsApp OTP through the official Meta WhatsApp Business Platform Cloud API; no password.
- Proposed D1 migration: `migrations/0002_investor_accounts.sql`.
- Security, API and onboarding requirements: `investor-account-spec.md`.
- These are source-controlled proposals only. No D1 database was provisioned or migrated; no Meta WABA, approved OTP template, access token or secret is configured; no OTP can be sent.
- The private workspace is designed for saved schemes, comparisons, goals and notes. All records must be scoped to the authenticated account on the server.
- Do not collect PAN, Aadhaar, bank credentials or KYC documents during account registration.
- OTP verification is separate from marketing consent.
- SMS may be considered as a separate fallback only after DLT-compliant provider onboarding and explicit approval.

## Source architecture
- Primary public NAV and scheme source: official AMFI NAVAll feed at https://portal.amfiindia.com/spages/NAVAll.txt (primary) with https://www.amfiindia.com/spages/NAVAll.txt as fallback.
- Official AMFI NAV download page: https://www.amfiindia.com/net-asset-value/nav-download.
- Secondary comparison source: MFapi.in bulk latest endpoint at https://api.mfapi.in/mf/latest.
- Public NAV values, reported dates, AMC, scheme group, category, plan, option and ISIN fields are taken from AMFI. MFapi.in is used only for secondary NAV/date comparison; it does not supply public display values or add provider-only schemes to the public catalogue.
- AMFI is mandatory. If both official AMFI hosts fail or return an invalid extract, the API returns an error and does not publish unverified fallback NAVs.
- MFapi.in data is not republished by the explorer; written permission would be required before changing that use.
- Public UI supports search by scheme/code/AMC and category filtering, sorts latest NAV dates first, and uses textContent for untrusted source strings.

## Existing-system protection
- Work only on branch `mf-platform-foundation`.
- Do not modify `main`, production Pages settings, DNS, lead functions/webhook safeguards, Make scenario 8646802, social schedules or connected accounts.
- Do not set secrets, environment flags, apply the proposed database schema, merge, or deploy to the production domain without separate approval.
- Do not use production D1 for testing. Any future database must be a separate staging D1 instance.
- No database, scheduled job, production setting, or live transaction integration is required for this source-only phase.

## Outstanding production checks
- Confirm applicable AMFI data-reuse terms in writing or obtain compliance/legal sign-off for the intended public factual display.
- Obtain written permission from MFapi.in before any future redistribution of its data.
- Complete Meta Business Portfolio verification, WABA/phone onboarding and authentication-template approval before enabling WhatsApp OTP.
- Approve privacy notice, consent wording, retention/deletion policy and security controls.
- Validate live endpoint behavior, source coverage and mismatch thresholds over multiple business days.
- Complete legal/compliance review, security review and UAT before a separately approved production release.
