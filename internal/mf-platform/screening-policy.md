# Screening and recommendation policy — v0.1

Status: Draft for owner and qualified compliance/legal review. No live recommendation is authorised by this document.

## 1. Product boundary
The engine supports factual discovery and scheme-selection assistance incidental to Corbitrage's AMFI-registered mutual fund distribution activity. It is not a comprehensive financial-planning or independent investment-advisory engine.

## 2. Public explorer
- May display factual scheme information from verified, permissioned sources.
- Must display source and as-of dates.
- Must distinguish Regular and Direct plans and Growth and IDCW options.
- Must not display universal "best", "top pick", "winner" or guaranteed-return labels.
- Search ordering must be neutral (e.g. name/category) or user-selected factual filters, not commission or undisclosed commercial ranking.
- Directory inclusion does not mean Corbitrage is empanelled with the AMC or can distribute that scheme.

## 3. Client screening hard gates
A candidate is excluded or placed on data hold if:
- scheme status is not verified active;
- required source data is stale, missing or unverified;
- plan/option identity is ambiguous;
- the applicable AMC empanelment/distribution authorisation is not verified active;
- scheme is restricted, suspended, wound up or otherwise unavailable;
- current risk/portfolio disclosure cannot be verified;
- client profile is incomplete, expired or internally inconsistent.

## 4. Suitability evidence
For each candidate, retain:
- investor objective and horizon used;
- accepted risk assessment version;
- scheme category and objective;
- current riskometer and relevant risk characteristics;
- liquidity and lock-in/exit-load considerations;
- portfolio, duration/credit/sector/concentration characteristics as relevant;
- data sources and as-of dates;
- exclusion reasons for rejected candidates;
- engine and policy versions.

Historical returns are descriptive only. They must not be used as a promise or a single-factor ranking. No metric alone determines suitability.

## 5. Human approval
- Screening output is internal and remains pending.
- An authorised reviewer must inspect the profile, evidence, exclusions, current scheme documents, empanelment and disclosures.
- Reviewer must record a reasoned approve/reject/request-information decision.
- No self-approval by the engine, model or automation.
- Only approved, current, versioned recommendations can be presented to the client.
- Material data changes or expired profiles trigger re-review.

## 6. Distribution boundary
- Corbitrage distribution workflow is Regular Plan only.
- Transaction handoff uses existing authorised infrastructure and valid ARN/EUIN mapping as applicable.
- No custody, pooling, payment collection, client bank credentials or direct order placement by this prototype.
- Do not claim all listed AMCs are empanelled.
- Do not expose internal commission data as a ranking input.
- Apply relevant commission and AMC-affiliation disclosures.

## 7. Privacy and security
- Collect only data necessary for the stated purpose.
- Separate public catalogue from confidential investor data.
- Use explicit, versioned consent and withdrawal handling.
- Do not collect PAN/Aadhaar/bank/KYC credentials in public enquiry forms.
- Enforce role-based access, encryption, retention limits and audit logging.
- Do not send personal financial data to external AI services without a documented lawful purpose, appropriate notice/consent and security review.

## 8. Launch blockers
No client recommendation or transaction function may go live until:
1. Qualified Indian securities counsel/compliance review signs off the activity boundary.
2. AMC empanelment and transaction-partner permissions are evidenced.
3. Source-data licence/reuse permissions are documented.
4. Privacy notice, consent and retention design are approved.
5. Security review and UAT pass.
6. Owner separately approves staging deployment and later production release.
