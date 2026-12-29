# CRM link (option A): consent-first, no automatic account sync

Rule: a website account is never copied into Zoho CRM on its own. A CRM lead is created only when the visitor submits the lead form themselves (with the consent box ticked). Signed-in visitors get name/email/phone prefilled by `prefill.js`.

## What this branch changes
`functions/api/lead.js` adds two fields to the payload sent to Make, decided server-side from the session cookie (a request body cannot set them):
- `account_linked`: true/false
- `account_method`: google | facebook | email | other | "" (empty when not linked)
No user id, email, name or photo goes across. If AUTH_DB is not bound (Production today) or anything fails, the lead is sent exactly as before with `account_linked:false`.

## Zoho CRM (done by the founder; nothing created automatically)
The Leads module has only standard fields. Suggested custom fields:
| Label | API name | Type |
|---|---|---|
| Website account | Website_Account | Checkbox |
| Sign-in method | Account_Method | Single line |
| Marketing consent | Marketing_Consent | Checkbox |
| Consent text version | Consent_Version | Single line |
| Consent time | Consent_Time | Date/Time |

## Make mapping (scenario 8646802 stays OFF until approved)
account_linked -> Website_Account; account_method -> Account_Method; marketing_consent -> Marketing_Consent; consent_text_version -> Consent_Version; submitted_at -> Consent_Time.

## Not in this change
Automatic contact creation, a "My requests" page (needs CRM reads), any investor data in the login store.
