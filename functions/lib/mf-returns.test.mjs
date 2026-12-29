import test from "node:test";
import assert from "node:assert/strict";
import { calculatePointToPointReturns, anniversaryDate, toISODate } from "./mf-returns.mjs";

test("normalizes supported NAV date formats and rejects invalid dates", () => {
  assert.equal(toISODate("22-Dec-2026"), "2026-12-22");
  assert.equal(toISODate("22-12-2026"), "2026-12-22");
  assert.equal(toISODate("2026-12-22"), "2026-12-22");
  assert.equal(toISODate("31-02-2026"), null);
});

test("anniversary date clamps leap day to the last valid day of February", () => {
  assert.equal(anniversaryDate("2024-02-29", 1), "2023-02-28");
});

test("calculates 1Y/3Y/5Y CAGR from the last NAV on or before each anniversary", () => {
  const rows = [
    { date:"22-12-2021", nav:"50" },
    { date:"22-12-2023", nav:"75" },
    { date:"22-12-2025", nav:"90" },
    { date:"22-12-2026", nav:"100" }
  ];
  const result = calculatePointToPointReturns(100, "22-Dec-2026", rows);
  assert.equal(result["1Y"], Number(((100/90)**(365.25/365)-1)*100).toFixed(2)*1);
  assert.ok(result["3Y"] !== null);
  assert.ok(result["5Y"] !== null);
});

test("withholds a period when the nearest earlier NAV is too far from its anniversary", () => {
  const rows = [{ date:"01-01-2025", nav:"90" }, { date:"22-12-2026", nav:"100" }];
  const result = calculatePointToPointReturns(100, "22-Dec-2026", rows);
  assert.equal(result["1Y"], null);
});

test("deduplicates repeated NAV dates before selecting anniversary values",()=>{const rows=[
  {date:"22-12-2025",nav:"90"},
  {date:"22-12-2025",nav:"999"},
  {date:"22-12-2026",nav:"100"},
  {date:"22-12-2026",nav:"200"}
];const result=calculatePointToPointReturns(100,"22-Dec-2026",rows);assert.equal(result["1Y"],Number(((100/90)**(365.25/365)-1)*100).toFixed(2)*1);});
