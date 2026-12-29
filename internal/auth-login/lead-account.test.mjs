import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { accountContext, onRequest } from "../../functions/api/lead.js";

function d1(db) { return { prepare(sql) { const st = db.prepare(sql); return { bind(...a) { return { first: async () => st.get(...a) ?? null, run: async () => st.run(...a) }; } }; } }; }
function makeDb() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["0001_auth_schema.sql", "0002_profile_columns.sql", "0003_phone_profile.sql", "0004_email_login.sql"]) {
    try { db.exec(fs.readFileSync(new URL(`./${f}`, import.meta.url), "utf8")); } catch {}
  }
  return db;
}
async function hash(v) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)); return Buffer.from(d).toString("base64url"); }
async function seed(db, token, { expires = Math.floor(Date.now() / 1000) + 3600, provider = "google" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  db.prepare("INSERT INTO auth_users (id,email,email_verified,created_at,updated_at) VALUES ('u1','a@b.co',1,?,?)").run(now, now);
  db.prepare("INSERT INTO auth_identities (id,user_id,provider,provider_subject,created_at) VALUES ('i1','u1',?, 's1',?)").run(provider, now);
  db.prepare("INSERT INTO auth_sessions (token_hash,user_id,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?)").run(await hash(token), "u1", now, expires, now);
}
const req = (cookie) => new Request("https://stg.example/api/lead", { method: "POST", headers: cookie ? { Cookie: cookie } : {} });

test("no AUTH_DB, no cookie or bad cookie means not linked", async () => {
  assert.deepEqual(await accountContext(req("__Host-corbitrage_session=x"), {}), { account_linked: false, account_method: "" });
  const db = makeDb(); const env = { AUTH_DB: d1(db) };
  assert.equal((await accountContext(req(), env)).account_linked, false);
  assert.equal((await accountContext(req("__Host-corbitrage_session=nope"), env)).account_linked, false);
});
test("valid session is linked with method only; expired is not", async () => {
  const db = makeDb(); await seed(db, "tok1", { provider: "email" }); const env = { AUTH_DB: d1(db) };
  assert.deepEqual(await accountContext(req("__Host-corbitrage_session=tok1"), env), { account_linked: true, account_method: "email" });
  const db2 = makeDb(); await seed(db2, "tok2", { expires: 1 });
  assert.equal((await accountContext(req("__Host-corbitrage_session=tok2"), { AUTH_DB: d1(db2) })).account_linked, false);
});
test("database error never blocks the lead", async () => {
  const env = { AUTH_DB: { prepare() { throw new Error("boom"); } } };
  assert.equal((await accountContext(req("__Host-corbitrage_session=x"), env)).account_linked, false);
});
test("a body claim cannot fake the flag; dry run still validates", async () => {
  const body = { name: "Asha Rao", phone: "9876543210", topic: "other", consent: true, account_linked: true, account_method: "google" };
  const r = new Request("https://stg.example/api/lead", { method: "POST", headers: { Origin: "https://stg.example", "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const res = await onRequest({ request: r, env: {} });
  assert.equal(res.status, 200); assert.equal((await res.json()).dispatched, false);
});
test("dispatch payload carries the server-side flag only", async () => {
  const db = makeDb(); await seed(db, "tok3"); let sent;
  const orig = globalThis.fetch; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return new Response("{}", { status: 200 }); };
  try {
    const body = { name: "Asha Rao", phone: "9876543210", topic: "other", consent: true, account_linked: false, account_method: "x" };
    const r = new Request("https://stg.example/api/lead", { method: "POST", headers: { Origin: "https://stg.example", "Content-Type": "application/json", Cookie: "__Host-corbitrage_session=tok3" }, body: JSON.stringify(body) });
    const res = await onRequest({ request: r, env: { AUTH_DB: d1(db), LEAD_WEBHOOK_ENABLED: "true", MAKE_WEBHOOK_URL: "https://make.invalid/x", MAKE_WEBHOOK_API_KEY: "k" } });
    assert.equal(res.status, 200);
    assert.equal(sent.account_linked, true); assert.equal(sent.account_method, "google");
    assert.ok(!("user_id" in sent) && !("picture" in sent));
  } finally { globalThis.fetch = orig; }
});
