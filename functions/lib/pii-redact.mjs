/**
 * Server-side PII redaction for free-text enquiry messages before forwarding to Make/Zoho CRM.
 * Preserves harmless investing context (e.g. "25k SIP for 10 years", "₹50,000") while removing
 * PAN, Aadhaar, IFSC, UPI IDs, bank/card/folio/CAN numbers, and OTP/PIN secrets.
 */

const PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/gi;
const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi;
// Aadhaar: 12 digits (optionally grouped 4-4-4 with spaces or hyphens), starting with 2-9
const AADHAAR_RE = /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g;
// UPI handle (avoid matching regular email domains with dots)
const UPI_RE = /\b[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,30}\b/g;
// Long numeric IDs (bank account / card / folio >= 9 digits, allowing spaces or hyphens inside cards)
const CARD_RE = /\b(?:\d{4}[\s-]){3}\d{4}\b/g;
const LONG_DIGITS_RE = /\b\d{9,18}\b/g;
// Labeled secrets / identifiers (e.g. "folio: 123456/78", "CAN 1234567890", "OTP 482910", "PIN=1234")
const LABELED_ID_RE = /\b(folio|can|account|a\/c|acct|otp|pin|password|passcode|cvv|routing|micr)\s*(?:no\.?|number|#|:|=|-|\s)\s*[A-Za-z0-9\/-]{3,24}\b/gi;
// Strip any HTML tags
const HTML_TAG_RE = /<[^>]*>/g;
// Also redact standard 10-digit Indian phone numbers inside message body
const PHONE_IN_MSG_RE = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/g;

export function sanitizeMessage(raw, maxLen = 500) {
  if (typeof raw !== "string") return { text: "", redacted: false };
  let out = raw.replace(HTML_TAG_RE, " ").trim();
  if (!out) return { text: "", redacted: false };

  const before = out;
  out = out
    .replace(PAN_RE, "[PAN]")
    .replace(IFSC_RE, "[IFSC]")
    .replace(CARD_RE, "[CARD]")
    .replace(AADHAAR_RE, "[AADHAAR]")
    .replace(LABELED_ID_RE, (_, label) => `${label}: [REDACTED]`)
    .replace(UPI_RE, "[UPI]")
    .replace(PHONE_IN_MSG_RE, "[PHONE]")
    .replace(LONG_DIGITS_RE, "[NUMBER]")
    .replace(/\s{2,}/g, " ")
    .trim();

  const redacted = out !== before;
  if (out.length > maxLen) out = out.slice(0, maxLen).trim();
  return { text: out, redacted };
}
