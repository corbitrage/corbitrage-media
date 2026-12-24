import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import {
  normalizeEmail, randomToken, sha256Hex, magicLinkExpiry, isUnexpired,
  sessionCookie, clearSessionCookie, sameOriginRequest, genericAcceptedResponse,
} from "./email-auth.mjs";

test("normalizes email and rejects malformed input", () => {
  assert.equal(normalizeEmail(" PERSON@Example.COM "), "person@example.com");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeEmail(""), null);
});

test("creates opaque 256-bit tokens and stable SHA-256 digests", async () => {
  const token = randomToken(webcrypto);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal((await sha256Hex(token, webcrypto)).length, 64);
  assert.notEqual(token, await sha256Hex(token, webcrypto));
});

test("magic links expire after ten minutes", () => {
  const expiry = magicLinkExpiry(1_000_000);
  assert.equal(Date.parse(expiry), 1_600_000);
  assert.equal(isUnexpired(expiry, 1_599_999), true);
  assert.equal(isUnexpired(expiry, 1_600_000), false);
});

test("session cookie is secure and host-only", () => {
  const cookie = sessionCookie("opaque", 3600);
  assert.match(cookie, /^__Host-corbitrage_session=opaque;/);
  for (const flag of ["Secure", "HttpOnly", "SameSite=Lax", "Path=/", "Max-Age=3600"]) {
    assert.ok(cookie.includes(flag));
  }
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

test("state-changing requests require exact allow-listed same origin", () => {
  const allowed = ["https://staging.example.test"];
  const good = new Request("https://staging.example.test/api/auth/link/request", {
    method: "POST", headers: { Origin: "https://staging.example.test" },
  });
  const bad = new Request("https://staging.example.test/api/auth/link/request", {
    method: "POST", headers: { Origin: "https://evil.example" },
  });
  assert.equal(sameOriginRequest(good, allowed), true);
  assert.equal(sameOriginRequest(bad, allowed), false);
  assert.equal(sameOriginRequest(new Request("https://staging.example.test"), allowed), false);
});

test("request response does not disclose account existence", () => {
  assert.deepEqual(genericAcceptedResponse(), {
    ok: true,
    message: "If this address can receive sign-in links, an email will arrive shortly.",
  });
});
