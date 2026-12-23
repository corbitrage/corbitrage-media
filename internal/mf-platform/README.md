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
- The prototype at `website/mutual-funds/` is a static shell. It has no live scheme data, no investor login, no recommendation or transaction capability.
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


## AMFI directory adapter (implementation status)
- Pages Function: `functions/api/mf/schemes.js`, exposed as `GET /api/mf/schemes`.
- Source endpoint: `https://www.amfiindia.com/spages/NAVAll.txt` (AMFI's public latest-NAV text download).
- The adapter parses scheme code, scheme name, AMC heading, broad source scheme group, NAV and NAV date; it does not calculate returns, rank schemes, or generate recommendations.
- The explorer UI supports text search and broad category filtering, displays a maximum of 100 matches at a time, and shows source retrieval time separately from each NAV date.
- **Fail-closed deployment flags:** set both `MF_EXPLORER_ENABLED=true` and `MF_DATA_REUSE_APPROVED=true` only after documented legal/source-reuse approval. If either is absent/false, the endpoint returns HTTP 503 with `MF_DATA_GATED`; no scheme data is served.
- The AMFI page confirms that latest NAV reports are downloadable, but public availability alone is not treated as a licence or permission to republish. Permission status remains `review_required`.
- Parser unit tests use a clearly synthetic AMFI-shaped fixture and can be run with `node --test functions/lib/amfi-parser.test.mjs`; these tests passed in the development runtime (4/4). They do not establish compatibility with a live AMFI download.
- The parser is isolated in `functions/lib/amfi-parser.mjs`; the endpoint now enforces the 8 MB limit while streaming the upstream response, before buffering the complete file.
- Parser validation against a fresh AMFI response, source terms review, AMC classification reconciliation, security review and compliance approval remain launch blockers.
- No database, schedule, production environment variable, deployment, or existing lead/social integration was changed by this commit.
