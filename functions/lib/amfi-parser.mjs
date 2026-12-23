/**
 * Parser for AMFI's semicolon-delimited NAVAll.txt download.
 * This module deliberately performs extraction only; it does not infer returns,
 * rank schemes, or establish scheme status/empanelment.
 */
export const MAX_ROWS = 50000;

export function categoryFromHeader(header = "") {
  const h = String(header).toLowerCase();
  if (/equity/.test(h)) return "Equity";
  if (/debt|money market|liquid|overnight|gilt/.test(h)) return "Debt";
  if (/hybrid|balanced|solution oriented/.test(h)) return "Hybrid";
  if (/index|etf|exchange traded/.test(h)) return "Index / ETF";
  return "Other";
}

function isSectionHeading(line) {
  return /^(open ended schemes|close ended schemes|interval fund schemes)\b/i.test(line);
}

function isColumnHeading(line) {
  return /^(scheme code|net asset value|scheme name)\b/i.test(line);
}

export function parseAmfi(sourceText) {
  if (typeof sourceText !== "string") throw new TypeError("AMFI source must be text");
  const text = sourceText.replace(/^\uFEFF/, "");
  const rows = [];
  let schemeGroup = "";
  let amc = "";

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    if (isSectionHeading(line)) {
      schemeGroup = line;
      continue;
    }
    if (isColumnHeading(line)) continue;

    const fields = line.split(";");
    const schemeCode = (fields[0] || "").trim();
    if (/^\d{4,8}$/.test(schemeCode) && fields.length >= 6) {
      const schemeName = (fields[3] || "").trim();
      const navText = (fields[4] || "").trim();
      const navDate = (fields[5] || "").trim();
      const nav = Number(navText);
      if (!schemeName || !navText || !navDate || !Number.isFinite(nav) || nav < 0) continue;

      rows.push({
        schemeCode,
        schemeName,
        amc,
        category: categoryFromHeader(schemeGroup),
        nav,
        navDate,
        source: "AMFI",
      });
      if (rows.length > MAX_ROWS) throw new Error("AMFI row limit exceeded");
      continue;
    }

    // AMC names are standalone headings; data/header rows are never treated as AMCs.
    if (!line.includes(";") && !isColumnHeading(line)) amc = line;
  }

  return rows;
}
