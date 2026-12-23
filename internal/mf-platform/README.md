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
- Primary public NAV and scheme source: official AMFI NAVAll feed at https://portal.amfiindia.com/spages/NAVAll.txt (primary) with https://www.amfiindia.com/spages/NAVAll.txt as fallback.
- Official AMFI NAV download page: https://www.amfiindia.com/net-asset-value/nav-download.
- Secondary comparison source: MFapi.in bulk latest endpoint at https://api.mfapi.in/mf/latest.
- Public NAV values, reported dates, AMC, scheme group, category, plan, option and ISIN fields are taken from AMFI. MFapi.in is used only for secondary NAV/date comparison; it does not supply public display values or add provider-only schemes to the public catalogue.
- AMFI is mandatory. If both official AMFI hosts fail or return an invalid extract, the API returns an error and does not publish unverified fallback NAVs.
- The adapter tries the official portal host first because live tests from the preview runtime showed the www host resetting connections while the portal host returned the eight-column NAVAll file.
- MFapi.in describes itself as a free/open API with no authentication, but its public documentation does not provide an explicit commercial redistribution licence. Its data is not republished by the explorer; written permission would still be required before changing that use.
- Scheme-code matches to MFapi.in are compared by reported NAV date and NAV value (tolerance 0.00005). Differences and unmatched records are explicitly labelled. AMFI remains the displayed source of truth.
- Freshness labels are relative to the newest NAV date in the AMFI dataset: same date, older by fewer than seven days, historical (seven or more days behind), or zero NAV. A historical label is not a claim that a scheme is closed.
- Response includes health counts for secondary-provider matches/unmatched records, NAV/date differences, historical records, zero NAVs and unspecified plans.
- Public UI supports search by scheme/code/AMC and category filtering, sorts latest NAV dates first, renders a maximum of 100 results, and uses textContent for untrusted source strings.

## Live verification
- Cloudflare preview page and API were tested using a headless browser.
- AMFI portal NAVAll endpoint returned HTTP 200 and the expected eight-column header.
- MFapi.in returned 38,166 records through the deployed API.
- In the comparison run, the AMFI feed contained 14,549 records; 14,549 AMFI scheme codes had a valid MFapi comparison record; 14,414 matched NAV and date exactly, 23 had NAV differences, and 112 had date differences. No AMFI scheme codes were missing from the MFapi dataset in this test.
- These are point-in-time operational checks, not a guarantee of future availability or accuracy.

## Tests
Run with Node.js:
node --test functions/lib/amfi-parser.test.mjs functions/lib/mf-data-quality.test.mjs

## Existing-system protection
- Work only on branch mf-platform-foundation, based on staging.
- Do not modify main, production Pages settings, DNS, lead functions/webhook safeguards, Make scenario 8646802, social schedules or connected accounts.
- Do not set secrets, environment flags, apply the proposed database schema, merge, or deploy to the production domain without separate approval.
- No database, scheduled job, production setting, or live transaction integration is required for this phase.

## Outstanding production checks
- Confirm applicable AMFI data-reuse terms in writing or obtain compliance/legal sign-off for the intended public factual display.
- Obtain written permission from MFapi.in before any future redistribution of its data; the current implementation uses it only for server-side comparison and does not display its data.
- Validate live endpoint behavior, AMFI/provider coverage, and mismatch thresholds over multiple business days.
- Complete legal/compliance review, security review, and UAT before a separately approved production release.
