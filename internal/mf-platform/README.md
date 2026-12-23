# Corbitrage Mutual Fund Platform — Foundation

Status: isolated implementation branch; not yet merged into production.

## Scope and regulatory guardrails
- Public factual mutual-fund explorer for scheme discovery and published NAV information.
- Public directory coverage does not imply AMC empanelment or distribution authorisation.
- Corbitrage Private Limited is an AMFI-registered Mutual Fund Distributor, ARN-336411; it is not a SEBI-registered Investment Adviser.
- Do not infer Regular/Direct plan, scheme status, investability, suitability or empanelment from a scheme name.
- Only independently verified and currently empanelled/authorised Regular Plans may enter a distribution shortlist.
- No client recommendations, transaction execution, custody or investor login is part of this public explorer.

## Source architecture
- Primary NAV retrieval provider: MFapi.in bulk latest endpoint, `https://api.mfapi.in/mf/latest`.
- Official cross-check: AMFI NAVAll text feed, `https://portal.amfiindia.com/spages/NAVAll.txt` (primary) with `https://www.amfiindia.com/spages/NAVAll.txt` as fallback.
- AMFI's official NAV download page: `https://www.amfiindia.com/net-asset-value/nav-download`.
- MFapi.in is a third-party API describing its dataset as an AMFI-sourced mirror. Public API availability is not proof of commercial redistribution rights; written rights and legal/compliance review remain production launch checks.
- The adapter fetches provider and AMFI data independently. The AMFI adapter tries the official portal host first because the `www` host reset connections from the preview runtime during live testing, then falls back to the `www` host. Provider data is served only when the provider payload validates. AMFI cross-check failures are surfaced as unavailable; the page does not pretend that a cross-check succeeded.
- Scheme-code matches are enriched with AMFI scheme name, AMC heading, original scheme-group heading, category, plan, option and ISIN fields. Missing plan/option values remain null; no name-based inference is used.
- NAV comparison is by scheme code, reported NAV date and NAV value (tolerance 0.00005). Differences and unmatched records are explicitly labelled.
- Freshness labels are relative to the newest NAV date in the same provider dataset: same date, older by fewer than seven days, historical (seven or more days behind), or zero NAV. A historical label is not a claim that a scheme is closed.
- Response includes data-health counts for matched/unmatched records, NAV/date mismatches, historical records, zero NAVs and unspecified plans.
- Public UI supports search by scheme/code/AMC and category filtering, renders a maximum of 100 results, and uses textContent for untrusted source strings.

## Tests
Run with Node.js:
`node --test functions/lib/amfi-parser.test.mjs functions/lib/mf-data-quality.test.mjs`

## Existing-system protection
- Work only on branch `mf-platform-foundation`, based on `staging`.
- Do not modify `main`, production Pages settings, DNS, lead functions/webhook safeguards, Make scenario 8646802, social schedules or connected accounts.
- Do not set secrets, environment flags, apply the proposed database schema, merge, or deploy without separate approval.
- No database, scheduled job, production setting, or live transaction integration is required for this phase.

## Outstanding production checks
- Obtain written confirmation of data reuse/redistribution rights for the chosen NAV provider and confirm applicable AMFI source terms.
- Validate live endpoint behavior, AMFI/provider coverage, and mismatch thresholds over multiple business days.
- Complete legal/compliance review, security review, and UAT before a separately approved production release.
