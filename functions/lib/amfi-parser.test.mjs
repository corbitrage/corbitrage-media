import test from "node:test";
import assert from "node:assert/strict";
import { parseAmfi, categoryFromHeader } from "./amfi-parser.mjs";

const fixture = [
  "\uFEFFExample Mutual Fund",
  "Open Ended Schemes ( Equity Scheme - Large Cap )",
  "Scheme Code;ISIN Div Payout;ISIN Growth;Scheme Name;Net Asset Value;Date",
  "100001;INF000A01001;INF000A01019;Example Large Cap Fund - Growth;25.1234;22-Dec-2026",
  "Close Ended Schemes ( Debt Scheme )",
  "Scheme Code;ISIN Div Payout;ISIN Growth;Scheme Name;Net Asset Value;Date",
  "200001;INF000B01001;INF000B01019;Example Bond Fund;10.5000;22-Dec-2026",
].join("\r\n");

test("parses scheme fields, AMC heading and category", () => {
  const rows = parseAmfi(fixture);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    schemeCode: "100001",
    schemeName: "Example Large Cap Fund - Growth",
    amc: "Example Mutual Fund",
    category: "Equity",
    nav: 25.1234,
    navDate: "22-Dec-2026",
    source: "AMFI",
  });
  assert.equal(rows[1].category, "Debt");
  assert.equal(rows[1].amc, "Example Mutual Fund");
});

test("recognises broad categories from AMFI section labels", () => {
  assert.equal(categoryFromHeader("Open Ended Schemes ( Hybrid Scheme )"), "Hybrid");
  assert.equal(categoryFromHeader("Other Scheme - Index Funds"), "Index / ETF");
  assert.equal(categoryFromHeader("Close Ended Schemes ( Debt Scheme )"), "Debt");
  assert.equal(categoryFromHeader("Unclassified"), "Other");
});

test("rejects malformed NAV rows and ignores blank lines", () => {
  const rows = parseAmfi([
    "Example AMC",
    "Open Ended Schemes ( Equity Scheme )",
    "12345;;;;not-a-number;22-Dec-2026",
    "12346;;;Missing NAV;;22-Dec-2026",
    "12347;;;Missing date;12.34;",
    "12348;;;Valid Fund;12.34;22-Dec-2026",
    "",
  ].join("\n"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].schemeCode, "12348");
});

test("requires text input", () => {
  assert.throws(() => parseAmfi(null), /must be text/);
});
