import test from "node:test";
import assert from "node:assert/strict";
import { buildMagicLinkEmail, sendMagicLinkEmail } from "./zeptomail.mjs";

test("builds a transactional sign-in message with escaped link", () => {
  const message = buildMagicLinkEmail({
    recipient: "person@example.com",
    link: "https://staging.example.test/api/auth/link/verify?token=abc123",
    fromAddress: "login@corbitrage.com",
  });
  assert.equal(message.to[0].email_address.address, "person@example.com");
  assert.equal(message.subject, "Your Corbitrage sign-in link");
  assert.match(message.htmlbody, /expires in <strong>10 minutes<\/strong>/);
  assert.match(message.textbody, /used only once/);
});

test("rejects non-HTTPS sign-in URLs", () => {
  assert.throws(() => buildMagicLinkEmail({
    recipient: "person@example.com",
    link: "http://example.test/login",
    fromAddress: "login@corbitrage.com",
  }), /HTTPS/);
});

test("sends through configured Zoho CPaaS endpoint with secret authorization", async () => {
  let captured;
  const result = await sendMagicLinkEmail({
    env: {
      ZEPTOMAIL_SEND_MAIL_TOKEN: "secret-token",
      ZOHO_CPAAS_EMAIL_API_URL: "https://cpaas.zoho.com/v1.1/email",
      ZEPTOMAIL_FROM_ADDRESS: "login@corbitrage.com",
    },
    recipient: "person@example.com",
    link: "https://staging.example.test/verify?token=abc",
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response("{}", { status: 200 });
    },
  });
  assert.deepEqual(result, { accepted: true });
  assert.equal(captured.options.headers.Authorization, "secret-token");
  assert.equal(captured.options.method, "POST");
  assert.equal(JSON.parse(captured.options.body).to[0].email_address.address, "person@example.com");
});

test("does not leak provider response body in errors", async () => {
  await assert.rejects(() => sendMagicLinkEmail({
    env: {
      ZEPTOMAIL_SEND_MAIL_TOKEN: "secret-token",
      ZOHO_CPAAS_EMAIL_API_URL: "https://cpaas.zoho.com/v1.1/email",
      ZEPTOMAIL_FROM_ADDRESS: "login@corbitrage.com",
    },
    recipient: "person@example.com",
    link: "https://staging.example.test/verify?token=abc",
    fetchImpl: async () => new Response("sensitive provider diagnostics", { status: 401 }),
  }), /HTTP 401/);
});
