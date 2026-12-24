# Corbitrage WhatsApp-First Customer Engagement — Phase 0–1 Technical Specification

Status: design specification only. No WhatsApp account, number, provider, workflow, database, secret, website, or production configuration has been changed.

Target repository branch: `mf-platform-foundation`  
Repository: `corbitrage/corbitrage-media`

## 1. Objective and operating model

Make WhatsApp the primary customer-facing interface for discovery, basic onboarding, relationship management, service requests, transaction initiation, and status notifications.

WhatsApp is not the system of record and is not itself the mutual-fund transaction execution or investor-authentication system. The Corbitrage website and authorised third-party platforms remain available for secure actions that cannot appropriately be completed in chat.

The existing passwordless email magic-link decision remains unchanged for website account authentication. Choosing WhatsApp-first does not authorise WhatsApp OTP, passwordless login through WhatsApp, or changes to the current login design.

## 2. Non-negotiable protection requirements

- Preserve the existing WhatsApp Business number and WhatsApp Business App. No disconnect, migration, re-registration, number replacement, or coexistence enrolment without a separate explicit approval after eligibility is confirmed.
- Do not register a new number as a workaround for Meta Developer access or policy restrictions.
- Do not use unofficial WhatsApp Web/browser automation.
- Do not change the production website, `main` branch, Cloudflare production settings, DNS, D1, secrets, Zoho Mail/MX, Make scenario 8646802, lead webhook safeguards, connected social accounts, or scheduled social posts.
- Keep all work source-only on `mf-platform-foundation` until separately approved.
- No live messages, campaigns, templates, provider registration, webhook activation, payment collection, document collection, or transaction submission during Phase 0–1.
- Do not store API tokens, access tokens, app secrets, customer personal data, or live phone numbers in source control.

## 3. Current assumptions and unresolved gates

Known from prior account review:
- Existing WhatsApp Business account is reported as approved with high quality.
- Business verification was previously shown as incomplete.
- The existing number's eligibility for WhatsApp Business Platform coexistence has not been confirmed.
- Meta Developer access was previously blocked by a device-security warning.
- Zoho CPaaS transactional-email review is separate and does not confer WhatsApp Platform access.

Phase 0 must establish, with current official provider guidance or written provider support:
1. Whether the existing number and account can use the official WhatsApp Business Platform.
2. Whether coexistence is available for this exact account and preserves the Business App experience, history and current operations to the required extent.
3. Whether Meta policy permits the intended mutual-fund distributor messaging and any proposed interactive/commerce features in India. Do not assume AMFI registration alone resolves Meta's regulated-vertical rules.
4. Which official direct or approved-BSP integration route is available, its pricing, message categories, template approval process, webhook requirements, data location and support arrangements.
5. Business verification and display-name requirements.
6. Whether Flows and interactive message features are enabled for the account and use case.

If any gate is unresolved or fails, remain in design/test mode. Do not migrate or alter the current number.

## 4. Phase 0 deliverables — channel and compliance validation

Create a decision record with evidence and date for each item:
- Account/number eligibility and coexistence route.
- Official Platform provider route and provider due diligence.
- Mutual-fund and financial-services policy assessment for India.
- Business verification and display-name requirements.
- Opt-in, opt-out, template and 24-hour customer-service-window requirements.
- Automation-to-human escalation requirement.
- Data processing terms, privacy/security obligations, retention and deletion.
- Message pricing and expected monthly cost at conservative, base and growth volumes.
- Provider outage, webhook retry, support and exit/migration plan.

No account action should be taken as part of validation unless separately approved.

## 5. Phase 1 deliverables — conversation design

### 5.1 Language and entry

Initial customer experience is Telugu-first, with an explicit English option. The customer initiates the conversation through a click-to-chat link, QR code, referral or other approved entry point. Do not send unsolicited messages.

### 5.2 Proposed top-level menu

1. Mutual Funds — factual scheme discovery, published NAV information, customer-initiated transaction request routing and status.
2. Accounting and Tax — GST, income-tax compliance, bookkeeping and audit preparation.
3. Company Compliance — incorporation, ROC and recurring compliance.
4. My Requests — service-ticket status, quotations, payment status and pending actions.
5. Speak to a Person — human support.

Menu labels and copy are drafts pending compliance review and approved template/interactive-message capability.

### 5.3 Basic onboarding fields

Collect only what is needed to route the request:
- Preferred name.
- Preferred language.
- City or service location, where relevant.
- Service interest.
- Preferred contact method/time, where relevant.
- Separate consent records for service communications and marketing communications.

Do not request or collect PAN, Aadhaar, bank-account details, card details, passwords, OTPs, KYC documents, identity-card numbers or full financial-account numbers in WhatsApp chat. Use an appropriately secured portal/provider flow for documents or sensitive actions.

### 5.4 Consent and communication preferences

Record, at minimum:
- Customer/channel identifier.
- Consent purpose (service vs marketing).
- Consent wording/version.
- Source and timestamp.
- Current status and withdrawal timestamp, if applicable.
- Message/template category and delivery reference where available.

Service consent must not be treated as marketing consent. Honour opt-outs promptly, suppress prohibited future sends, and provide a human-support route. Business-initiated messages outside the applicable customer-service window must use approved templates. Confirm the current policy and pricing at implementation time.

### 5.5 Human handoff

Handoff triggers:
- Customer asks for a person.
- Complaint, dispute, suspected fraud, privacy request or opt-out ambiguity.
- Investment suitability/advice request outside the approved factual/distribution script.
- Transaction state is pending, failed, contradictory or unknown.
- Provider/API failure or webhook reconciliation mismatch.
- Repeated intent-classification failure.

The bot must not claim a transaction succeeded until an authorised provider confirms the status.

## 6. Customer and service data model (logical, not provisioned)

Proposed entities:
- `customer_profiles`: internal customer ID, WhatsApp identifier in protected storage, display name, language, created/updated timestamps, status.
- `communication_consents`: customer ID, purpose, channel, wording version, source, status, timestamps.
- `conversation_sessions`: provider conversation/message references, current intent, state, timestamps, expiry.
- `service_requests`: request ID, customer ID, service category, summary, status, assigned queue, timestamps.
- `request_events`: append-only status/event history, actor/system, source reference, timestamp.
- `message_outbox`: approved message intent, template identifier, recipient reference, idempotency key, status and provider message ID.
- `webhook_inbox`: provider event ID, signature-validation result, received time, processing state and deduplication key.

Data minimisation:
- Prefer internal customer IDs over phone numbers in downstream systems.
- Encrypt sensitive identifiers at rest and restrict access.
- Never log message bodies or secrets by default.
- Define retention and deletion schedules before storing production data.
- Do not store KYC or transaction credentials in this engagement database.

This is a logical model only. No schema has been applied and no database has been provisioned.

## 7. n8n workflow specification (not connected or activated)

Keep new workflows separate from existing lead-generation automation.

A. `wa_inbound_verify_and_route`
- Receive provider webhook.
- Verify provider signature and expected account/phone-number identifier.
- Enforce request size and content-type limits.
- Deduplicate provider event/message IDs.
- Normalise event and resolve customer record.
- Check consent, opt-out and conversation-window state before any outbound action.
- Route to approved intent handler or human queue.
- Persist minimal audit event.

B. `wa_onboarding_capture`
- Ask one question at a time.
- Validate only basic routing fields.
- Capture service/marketing consent separately.
- Create/update customer profile and onboarding state.
- Confirm captured preferences to customer.

C. `wa_service_request`
- Create a unique service request.
- Assign the correct queue.
- Return request reference.
- Send status updates only through the approved messaging rules.

D. `wa_outbound_dispatch`
- Accept an internal notification event, not arbitrary free-form content.
- Check opt-out, template approval, category and applicable service window.
- Apply rate limits and idempotency.
- Dispatch only through the approved provider.
- Store provider response and message ID.
- Route errors to retry/dead-letter queue with bounded retries.

E. `wa_human_handoff`
- Create support task with minimal context.
- Notify the authorised internal queue.
- Stop bot responses while a human owns the conversation, unless the customer explicitly resumes automation.

F. `wa_status_reconciliation`
- Consume provider status callbacks.
- Verify and deduplicate callbacks.
- Update internal state only from authenticated provider events.
- Escalate unknown or conflicting states.

No workflow is created in n8n, connected to a provider, or activated in this phase.

## 8. Transaction boundaries

### Mutual-fund transactions
WhatsApp may capture a customer-initiated request and route the customer to an eligible authorised transaction platform. It must not treat a chat reply, button click, or unverified message as the final order authorisation.

Before any live integration:
- Confirm Corbitrage's MFD eligibility and onboarding with the chosen exchange/authorised platform.
- Confirm permitted API capabilities and transaction types.
- Complete investor registration and required consent on the authorised platform.
- Preserve required investor authentication (including applicable two-factor authentication).
- Use provider-issued transaction references and status callbacks.
- Reconcile submitted, pending, rejected, failed and successful states.
- Never represent a request as an executed order without provider confirmation.

### Accounting/tax/company service payments
WhatsApp may explain a service, capture non-sensitive requirements, share a quotation and route the customer to a secure payment gateway. Verify payment server-side through gateway callbacks/API before marking paid. Documents must be uploaded through a secure portal, not WhatsApp chat.

## 9. Security and reliability requirements

- Verify webhook signatures and account identifiers.
- Use HTTPS and secret-manager storage for credentials; never hardcode secrets.
- Apply least-privilege access and separate development/staging/production credentials.
- Idempotency for inbound messages, outbound messages, service requests and transaction references.
- Bounded retries, dead-letter handling and alerting.
- Audit state transitions without retaining unnecessary message content.
- Validate all customer-controlled text before use in downstream systems.
- Rate-limit customer and provider endpoints.
- Provide opt-out and human escalation.
- Reconcile asynchronous callbacks; do not infer success from HTTP acceptance alone.
- Threat-model account takeover, spoofed webhooks, duplicate events, replay, data leakage and operator error.

## 10. Acceptance criteria for Phase 0–1

Phase 0 is complete only when:
- Official Platform route and exact-number eligibility are evidenced.
- Coexistence impact is understood and accepted, or a safe no-migration route is documented.
- Financial-services policy assessment is recorded for India and the intended use cases.
- Provider pricing, terms, security and operational requirements are reviewed.
- No existing number/account configuration was changed.

Phase 1 is complete only when:
- Telugu and English conversation maps are reviewed.
- Basic onboarding fields and separate consent wording are approved.
- Opt-out, template, customer-service-window and human-handoff paths are documented.
- Sensitive-data boundaries are explicit in every flow.
- Logical data model and n8n workflow contracts are reviewed.
- Test cases cover duplicate/replayed webhooks, opt-out, expired conversation window, unapproved template, human handoff, provider failure and unknown transaction status.

## 11. Explicit exclusions / separate approvals

This document does not authorise:
- WhatsApp number migration, coexistence enrolment or registration.
- Meta app creation, business verification submission or provider signup.
- Live webhook URLs, outbound messaging or template submission.
- n8n credential creation or workflow activation.
- D1/database provisioning or schema migration.
- Collection of customer data or documents.
- Payment gateway activation or collection.
- Mutual-fund order submission or execution.
- Production website, DNS, Cloudflare, secrets, lead webhook, Make, Zoho Mail, social schedule or production deployment changes.

## 12. Next implementation gate

After Phase 0–1 review and explicit approval, the next source-only work can define provider-neutral webhook handlers, message/consent state machines, schema migrations and automated tests on `mf-platform-foundation`. Live provider connection and staging data provisioning remain separate approval gates.
