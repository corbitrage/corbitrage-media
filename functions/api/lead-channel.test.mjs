import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { CHANNELS, validate, onRequest } from "./lead.js";

const base = {
  name: "Asha Rao",
  phone: "9876543210",
  topic: "sip-planning",
  consent: true,
};

test("validate accepts every allowlisted channel and normalizes case/whitespace", () => {
  for (const ch of CHANNELS) {
    const res = validate({ ...base, channel: `  ${ch.toUpperCase()}  ` });
    assert.equal(res.valid, true);
    assert.equal(res.clean.channel, ch);
  }
});

test("validate strips unknown, injected, or non-string channels without failing the lead", () => {
  for (const bad of ["", "unknown", "utm_google", "<script>alert(1)</script>", "sippu;drop", null, undefined, 123, ["sippu"], { a: 1 }]) {
    const res = validate({ ...base, channel: bad });
    assert.equal(res.valid, true);
    assert.equal(res.clean.channel, "");
  }
});

test("onRequest forwards allowlisted channel on webhook dispatch and keeps dry-run safe", async () => {
  const dryReq = new Request("https://stg.example/api/lead", {
    method: "POST",
    headers: { Origin: "https://stg.example", "Content-Type": "application/json" },
    body: JSON.stringify({ ...base, channel: "sippu" }),
  });
  const dryRes = await onRequest({ request: dryReq, env: {} });
  assert.equal(dryRes.status, 200);
  const dryJson = await dryRes.json();
  assert.equal(dryJson.dryRun, true);
  assert.equal(dryJson.dispatched, false);

  let sent;
  const orig = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    sent = JSON.parse(o.body);
    return new Response("{}", { status: 200 });
  };
  try {
    const env = { LEAD_WEBHOOK_ENABLED: "true", MAKE_WEBHOOK_URL: "https://make.invalid/x", MAKE_WEBHOOK_API_KEY: "k" };

    const okReq = new Request("https://stg.example/api/lead", {
      method: "POST",
      headers: { Origin: "https://stg.example", "Content-Type": "application/json" },
      body: JSON.stringify({ ...base, channel: " DIVINE ", extraField: "ignored" }),
    });
    const okRes = await onRequest({ request: okReq, env });
    assert.equal(okRes.status, 200);
    assert.equal(sent.channel, "divine");
    assert.equal("extraField" in sent, false);

    const badReq = new Request("https://stg.example/api/lead", {
      method: "POST",
      headers: { Origin: "https://stg.example", "Content-Type": "application/json" },
      body: JSON.stringify({ ...base, channel: "not-allowed" }),
    });
    const badRes = await onRequest({ request: badReq, env });
    assert.equal(badRes.status, 200);
    assert.equal(sent.channel, "");
  } finally {
    globalThis.fetch = orig;
  }
});

test("form.js readChannel allows only whitelisted ?ch= values", () => {
  const code = fs.readFileSync(new URL("../../website/assets/js/form.js", import.meta.url), "utf8");
  const ctx = { window: {}, URLSearchParams };
  vm.runInNewContext(code, ctx);
  assert.equal(typeof ctx.window.CorbForm.readChannel, "function");
  assert.equal(ctx.window.CorbForm.readChannel("?ch=sippu"), "sippu");
  assert.equal(ctx.window.CorbForm.readChannel("?foo=1&ch=DIVINE"), "divine");
  assert.equal(ctx.window.CorbForm.readChannel("?ch=%20wa%20"), "wa");
  assert.equal(ctx.window.CorbForm.readChannel("?ch=arbitrary"), "");
  assert.equal(ctx.window.CorbForm.readChannel("?ch=<script>"), "");
  assert.equal(ctx.window.CorbForm.readChannel(""), "");
  assert.equal(ctx.window.CorbForm.readChannel(undefined), "");
});
