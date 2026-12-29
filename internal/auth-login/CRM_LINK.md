# CRM link: consent-first, no automatic account sync

Rule: a website account is never copied into Zoho CRM on its own. A CRM lead is created only when the visitor submits the lead form themselves and ticks the required enquiry-consent checkbox. Signed-in visitors may have their name, email and saved phone number prefilled; the fields remain editable.

## What the website sends

`functions/api/lead.js` decides these account-context fields server-side from the signed-in session cookie (they cannot be spoofed in the request body):
- `account_linked`: true/false
- `account_method`: google | facebook | email | other | empty when not linked

The lead payload also includes the enquiry-consent flag, optional marketing-consent flag, consent-text version, and submission timestamp. No user ID or profile photo is sent to Make. When auth storage is not configured or session lookup fails, the lead continues with `account_linked:false`.

## Zoho CRM — approved Option 1 (29 Dec 2026)

Do not create custom fields or upgrade the Zoho edition. Map the consent evidence into the standard Leads **Description** field. The first line is structured and searchable:

`Website account: {{account_linked}} ({{account_method}}) | Enquiry consent: {{consent}} | Marketing consent: {{marketing_consent}} | Consent text: {{consent_text_version}} | Submitted: {{submitted_at}}`

Then include the enquiry topic and message on following lines. Enquiry consent and marketing consent remain separate; a sign-in does not imply marketing consent.

Set the standard **Lead Source** field to `Website`.

## Make scenario

Scenario `8646802` — “Corbitrage: Website enquiry -> email alert + Zoho CRM Lead” — remains OFF until the production lead endpoint is configured and end-to-end tests pass. The Zoho CRM module mapping has been updated to use the standard Description field and Lead Source `Website`. No custom fields were created.

## Not included

- No automatic contact or lead creation merely because someone signs in.
- No “My requests” page; that requires a separately reviewed CRM read integration.
- No investor data in the login store.
- No production activation, webhook dispatch, or change to the existing lead security checks.
