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
- Initial sign-in channel: passwordless email magic link; no password and no OTP entry.
- WhatsApp-first is the selected customer engagement model for discovery, basic onboarding, relationship management, service requests, transaction initiation and status notifications, subject to official Platform eligibility and policy approval.
- WhatsApp-first does not change the email magic-link login decision and does not authorise WhatsApp OTP/login in this release.
- WhatsApp is not the system of record or mutual-fund execution/authentication engine. Sensitive actions and regulated transactions must complete through secure, authorised provider flows.
- Implementation requirements: investor-account-spec.md, email-magic-link-implementation.md and whatsapp-first-implementation-plan.md.
- Provider-independent security primitives and unit tests are source-controlled in functions/lib/email-auth.mjs and functions/lib/email-auth.test.mjs.
- No transactional email provider, sender-domain verification, staging D1 database, secrets or authentication route is configured or enabled.
- The private workspace is designed for saved schemes, comparisons, goals and notes. All records must be scoped to the authenticated account on the server.
- Do not collect PAN, Aadhaar, bank credentials or KYC documents during account registration.
- Authentication verification is separate from marketing consent.
- No live email is sent in this source-only phase.

## Source architecture
- Primary public NAV and scheme source: official AMFI NAVAll feed at https://portal.amfiindia.com/spages/NAVAll.txt (primary) with https://www.amfiindia.com/spages/NAVAll.txt as fallback.
- Official AMFI NAV download page: https://www.amfiindia.com/net-asset-value/nav-download.
- Secondary comparison source: MFapi.in bulk latest endpoint at https://api.mfapi.in/mf/latest.
- Official AMFI NAV values, reported dates, AMC, scheme group, category, plan, option and ISIN fields are taken from AMFI. MFapi.in is used only for secondary NAV/date comparison; it does not supply public display values or add provider-only schemes to the public catalogue.
- AMFI is mandatory. If both official AMFI hosts fail or return an invalid extract, the API returns an error and does not publish unverified fallback NAVs.
- MFapi.in data is not republished by the explorer; written permission would be required before changing that use.
- Public UI supports search by scheme/code/AMC and category filtering, sorts latest NAV dates first, and uses textContent for untrusted source strings.

## Existing-system protection
- Work only on branch mf-platform-foundation.
- Do not modify main, production Pages settings, DNS, lead functions/webhook safeguards, Make scenario 8646802, social schedules or connected accounts.
- Do not set secrets, environment flags, apply any proposed database schema, merge, or deploy to the production domain without separate approval.
- Do not use production D1 for testing. Any future database must be a separate staging D1 instance.
- No database, scheduled job, production setting, or live transaction integration is required for this source-only phase.
- Preserve the existing WhatsApp Business number and App. No migration, coexistence enrolment, re-registration, replacement number, live messaging or provider activation without separate explicit approval.

## Outstanding production checks
- Confirm applicable AMFI data-reuse terms in writing or obtain compliance/legal sign-off for the intended public factual display.
- Obtain written permission from MFapi.in before any future redistribution of its data.
- Select a transactional email provider and verify sender-domain identity without changing existing Zoho Mail MX records.
- Approve privacy notice, consent wording, retention/deletion policy and security controls.
- Complete WhatsApp Platform exact-number eligibility/coexistence checks, official provider due diligence and India financial-services policy review before any WhatsApp connection or live messaging.
- Confirm mutual-fund transaction-provider MFD eligibility and authentication requirements before any order integration.
- Implement and test isolated staging persistence and email delivery before enabling magic-link routes.
- Validate live endpoint behavior, source coverage and mismatch thresholds over multiple business days.
- Complete legal/compliance review, security review and UAT before a separately approved production release.
