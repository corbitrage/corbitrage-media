import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeMessage } from "./pii-redact.mjs";
import { validate, onRequest } from "../api/lead.js";

test("preserves harmless investing amounts and goal descriptions", () => {
  const input = "I want a 25k SIP for 10 years, maybe ₹50,000 lumpsum for daughter's college.";
  const res = sanitizeMessage(input);
  assert.equal(res.text, input);
  assert.equal(res.redacted, false);
});

test("redacts PAN, Aadhaar, IFSC, UPI, cards, phones, long digits, HTML, and labeled IDs", () => {
  const cases = [
    ["My PAN is ABCDE1234F", "My PAN is [PAN]"],
    ["Aadhaar 2345 6789 0123", "Aadhaar [AADHAAR]"],
    ["IFSC SBIN0001234 please", "IFSC [IFSC] please"],
    ["UPI name@okhdfcbank", "UPI [UPI]"],
    ["Card 4111 2222 3333 4444", "Card [CARD]"],
    ["Call me on 9876543210", "Call me on [PHONE]"],
    ["Acct 123456789012", "Acct: [REDACTED]"],
    ["Folio no. 123456/78", "Folio: [REDACTED]"],
    ["CAN: 12345678901", "CAN: [REDACTED]"],
    ["OTP 482910", "OTP: [REDACTED]"],
    ["PIN=1234", "PIN: [REDACTED]"],
    ["<b>Hello</b> <script>x</script> SIP", "Hello x SIP"],
    ["Ref 12345678901234", "Ref [NUMBER]"],
  ];
  for (const [input, expected] of cases) {
    const res = sanitizeMessage(input);
    assert.equal(res.text, expected, `failed for: ${input}`);
    assert.equal(res.redacted, true, `expected redacted=true for: ${input}`);
  }
});

test("validate and onRequest forward sanitized message only", async () => {
  const v = validate({
    name: "Asha Rao",
    phone: "9876543210",
    topic: "sip-planning",
    consent: true,
    message: "Want 25k SIP. My PAN is ABCDE1234F and IFSC HDFC0001234",
  });
  assert.equal(v.valid, true);
  assert.equal(v.clean.message, "Want 25k SIP. My PAN is [PAN] and IFSC [IFSC]");
  assert.equal(v.clean.message_redacted, true);

  let sent;
  const orig = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    sent = JSON.parse(o.body);
    return new Response("{}", { status: 200 });
  };
  try {
    const req = new Request("https://stg.example/api/lead", {
      method: "POST",
      headers: { Origin: "https://stg.example", "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Asha Rao",
        phone: "9876543210",
        topic: "sip-planning",
        consent: true,
        message: "25k SIP, PAN ABCDE1234F",
      }),
    });
    const res = await onRequest({
      request: req,
      env: { LEAD_WEBHOOK_ENABLED: "true", MAKE_WEBHOOK_URL: "https://make.invalid/x", MAKE_WEBHOOK_API_KEY: "k" },
    });
    assert.equal(res.status, 200);
    assert.equal(sent.message, "25k SIP, PAN [PAN]");
    assert.equal(sent.message_redacted, true);
  } finally {
    globalThis.fetch = orig;
  }
});
