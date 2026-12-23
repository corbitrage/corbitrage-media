# Corbitrage Mutual Fund Platform — Foundation

Status: planning and non-production foundation. This directory is internal and is outside the Pages output directory (`website/`).

## Scope
- Public factual mutual-fund explorer covering the Indian scheme universe where source data and reuse permissions are verified.
- Client-only scheme-selection assistance within the permitted incidental MFD scope.
- Automated screening with mandatory authorised human approval.
- Regular Plan distribution through existing authorised infrastructure only.

## Regulatory guardrails
- Corbitrage Private Limited: AMFI-registered Mutual Fund Distributor, ARN-336411.
- Do not describe ARN/EUIN as SEBI registration numbers.
- Do not describe Corbitrage as a SEBI-registered Investment Adviser.
- Public directory coverage does not imply AMC empanelment or distribution authorisation.
- Only currently empanelled/authorised schemes may enter a client distribution shortlist.
- Do not independently execute transactions, hold client money/securities, or collect bank/KYC credentials in the public website.
- No recommendation is client-visible until human approval and disclosure checks pass.
- Legal/compliance owner must approve final scope, disclosures, source permissions and partner handoff before any client launch.

## Existing-system protection
- Work only on branch `mf-platform-foundation`, created from `staging`.
- Do not modify `main`, production Pages settings, DNS, current lead functions, current webhook safeguards, Make scenario 8646802, social schedules or connected accounts.
- The page at `website/mutual-funds/` is a public factual information and education shell. Live NAV data remains disabled by default; it has no investor login, client recommendation or transaction capability.
- No deployment is performed by this change.

## Planned phases
1. Verify legal scope, AMC empanelment and data licences.
2. Build and reconcile scheme master and official data ingestion.
3. Build public explorer against verified data.
4. Add protected client profiling and screening.
5. Add human approval, disclosures and authorised Regular Plan handoff.
6. Security, compliance, UAT and separately approved staging deployment.

## Files
- `schema.sql`: proposed D1 schema; not yet applied to any database.
- `screening-policy.md`: eligibility and review controls.
- `data-source-register.csv`: source onboarding checklist; entries are candidates, not verified permissions.


## Public NAV explorer adapter (implementation status)
- Pages Function: `functions/api/mf/schemes.js`, exposed as `GET /api/mf/schemes`.
- Runtime provider: `https://api.mfapi.in/mf/latest` (MFapi.in JSON API). Its public documentation describes a free, open API with no authentication and fair-use rate limiting; it describes its NAV dataset as AMFI-sourced. AMFI remains the authoritative verification source: `https://www.amfiindia.com/net-asset-value/nav-download`.
- The adapter normalises MFapi.in latest-NAV JSON rows to scheme code, scheme name, fund house, plan/option when explicit in the scheme name, category/type, NAV and reported date. Blank or `-` ISINs and blank plan/option values are preserved as null; zero NAV values are retained as source facts and must not be treated as proof that a scheme is currently investable. It does not calculate returns, rank schemes, or generate recommendations.
- The public explorer UI supports text search and broad category filtering, displays a maximum of 100 matches at a time, and shows source retrieval time separately from each NAV date. It explicitly labels blank plan/option fields as unspecified, displays the original AMFI scheme-group label, flags zero NAV for status verification, and marks NAV dates older than the latest date present in the same AMFI extract. This is a relative data-date warning only; it does not assert that a scheme is inactive or closed. The public page is indexable, but the API now fetches the public MFapi.in latest dataset and labels the third-party source.
- The NAV API fetches the latest MFapi.in dataset on request, validates and normalises rows, and uses short HTTP caching. It returns a clear 502 when the upstream source fails; it never substitutes fabricated or hard-coded NAVs.
- MFapi.in documents a free/open API with no authentication and fair-use rate limiting. Commercial redistribution/licensing terms are not explicit in the reviewed API documentation. Moneycontrol terms prohibit automated extraction and redistribution absent separate written authorisation. MFapi.in is used as the practical public API source for this preview; commercial data rights remain a production launch check.
- Parser unit tests use synthetic fixtures matching the actual eight-column AMFI layout and can be run with `node --test functions/lib/amfi-parser.test.mjs`. The updated fixture suite passed 5/5 tests with `node --test functions/lib/amfi-parser.test.mjs`. The uploaded 22-Dec-2026 NAV extract was also run through the corrected JavaScript parser: 14,549 records parsed, mapped to 56 AMC headings, with no missing AMC labels; 8,853 records carry NAV date 22-Dec-2026 and 5,696 have older NAV dates; 247 records have zero NAV, and 5,711 / 5,714 records have blank plan / option fields respectively. These counts are file-specific and do not establish source permission, active status or distribution eligibility.
- The parser is isolated in `functions/lib/amfi-parser.mjs`; the endpoint now enforces the 8 MB limit while streaming the upstream response, before buffering the complete file.
- The parser's column mapping has been corrected to match the uploaded eight-column AMFI extract. Live provider availability should be rechecked after deployment. Commercial data rights, AMC/category reconciliation, security review and compliance approval remain production launch checks.
- No database, schedule, production environment variable, deployment, or existing lead/social integration was changed by this commit.
