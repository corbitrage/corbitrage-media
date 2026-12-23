import test from "node:test";
import assert from "node:assert/strict";
import { parseAmfi, categoryFromHeader } from "./amfi-parser.mjs";

const fixture = [
  "\uFEFFScheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Plan;Option;Net Asset Value;Date",
  "Open Ended Schemes( Equity Scheme - Large Cap )",
  "Example Mutual Fund",
  "100001;INF000A01001;INF000A01019;Example Large Cap Fund;Direct Plan;Growth Option;25.1234;22-Dec-2026",
  "100002;-;-;Example Large Cap Fund;Regular Plan;IDCW Option;10.5000;22-Dec-2026",
  "Close Ended Schemes(Debt Scheme - Other Debt Scheme)",
  "200001;INF000B01001;-;Example Bond Fund;Direct Plan;Growth;0.0000;22-Dec-2026",
  "200002;INF000B01002;-;Legacy Scheme;;;;12.34;22-Dec-2026",
].join("\r\n");

test("parses the actual eight-column AMFI NAVAll layout", () => {
  const rows = parseAmfi(fixture);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], {
    schemeCode: "100001",
    isinDivPayoutOrGrowth: "INF000A01001",
    isinDivReinvestment: "INF000A01019",
    schemeName: "Example Large Cap Fund",
    plan: "Direct Plan",
    option: "Growth Option",
    amc: "Example Mutual Fund",
    schemeGroup: "Open Ended Schemes( Equity Scheme - Large Cap )",
    category: "Equity",
    nav: 25.1234,
    navDate: "22-Dec-2026",
    source: "AMFI",
  });
  assert.equal(rows[1].isinDivPayoutOrGrowth, null);
  assert.equal(rows[1].isinDivReinvestment, null);
  assert.equal(rows[1].plan, "Regular Plan");
  assert.equal(rows[1].option, "IDCW Option");
  assert.equal(rows[2].category, "Debt");
  assert.equal(rows[2].nav, 0);
});

test("recognises broad categories from AMFI section labels", () => {
  assert.equal(categoryFromHeader("Open Ended Schemes ( Equity Scheme )"), "Equity");
  assert.equal(categoryFromHeader("Open Ended Schemes ( Hybrid Scheme )"), "Hybrid");
  assert.equal(categoryFromHeader("Other Scheme - Index Funds"), "Index / ETF");
  assert.equal(categoryFromHeader("Close Ended Schemes ( Debt Scheme )"), "Debt");
  assert.equal(categoryFromHeader("Solution Oriented Schemes - Retirement Fund"), "Other");
  assert.equal(categoryFromHeader("Unclassified"), "Other");
});

test("rejects malformed rows, invalid NAV dates and non-eight-column records", () => {
  const rows = parseAmfi([
    "Example AMC",
    "Open Ended Schemes ( Equity Scheme )",
    "12345;A;B;Malformed;Direct Plan;Growth;not-a-number;22-Dec-2026",
    "12346;A;B;Bad date;Direct Plan;Growth;12.34;31-Feb-2026",
    "12347;A;B;Wrong layout;12.34;22-Dec-2026",
    "12348;A;B;Valid Fund;Direct Plan;Growth;12.34;22-Dec-2026",
    "",
  ].join("\n"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].schemeCode, "12348");
});

test("preserves blank plan and option as null and accepts zero NAV", () => {
  const rows = parseAmfi([
    "Example AMC",
    "Open Ended Schemes ( Debt Scheme )",
    "12349;-;-;Segregated Portfolio;;;0.0000;11-Sep-2023",
  ].join("\n"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].plan, null);
  assert.equal(rows[0].option, null);
  assert.equal(rows[0].nav, 0);
});

test("requires text input", () => {
  assert.throws(() => parseAmfi(null), /must be text/);
});
