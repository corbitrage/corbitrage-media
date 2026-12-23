import test from "node:test";
import assert from "node:assert/strict";
import { qualityFor, compareNav } from "./mf-data-quality.mjs";

test("marks same-date and recent NAV records separately from historical records", () => {
  const base = { nav: 10, navDate: "22-12-2026", navDateISO: "2026-12-22" };
  assert.equal(qualityFor(base, "2026-12-22").status, "latest");
  assert.equal(qualityFor({ ...base, navDateISO: "2026-12-20" }, "2026-12-22").status, "older_than_latest");
  assert.equal(qualityFor({ ...base, navDateISO: "2026-12-10" }, "2026-12-22").status, "historical");
});

test("zero NAV is flagged independently of date", () => {
  assert.equal(qualityFor({ nav: 0, navDateISO: "2026-12-22" }, "2026-12-22").status, "zero_nav");
});

test("compares provider NAV and date with AMFI record", () => {
  const provider = { nav: 12.3456, navDate: "22-12-2026" };
  assert.equal(compareNav(provider, { nav: 12.3456, navDate: "22-Dec-2026" }), "matched");
  assert.equal(compareNav(provider, { nav: 12.3457, navDate: "22-12-2026" }), "nav_mismatch");
  assert.equal(compareNav(provider, { nav: 12.3456, navDate: "21-12-2026" }), "date_mismatch");
});
