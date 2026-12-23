/**
 * Parser for AMFI's semicolon-delimited NAVAll.txt download.
 * Extraction only: this module does not infer returns, rank schemes,
 * or establish scheme status/empanelment.
 */
export const MAX_ROWS = 50000;

export function categoryFromHeader(header = "") {
  const h = String(header).toLowerCase();
  if (/equity/.test(h)) return "Equity";
  if (/hybrid|balanced/.test(h)) return "Hybrid";
  if (/index|etf|exchange traded/.test(h)) return "Index / ETF";
  if (/debt|money market|liquid|overnight|gilt/.test(h)) return "Debt";
  return "Other";
}

function isSectionHeading(line) {
  return /^(open ended schemes|close ended schemes|interval fund schemes)\b/i.test(line);
}

function isColumnHeading(line) {
  return /^scheme code\s*;/i.test(line);
}

function parseNavDate(value) {
  const match = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(value);
  if (!match) return false;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months.findIndex((m) => m.toLowerCase() === match[2].toLowerCase());
  if (month < 0) return false;
  const day = Number(match[1]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day;
}

function optionalField(value) {
  const field = String(value ?? "").trim();
  return !field || field === "-" ? null : field;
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
    if (/^\d{4,8}$/.test(schemeCode) && fields.length === 8) {
      const schemeName = (fields[3] || "").trim();
      const plan = (fields[4] || "").trim();
      const option = (fields[5] || "").trim();
      const navText = (fields[6] || "").trim();
      const navDate = (fields[7] || "").trim();
      const nav = Number(navText);

      if (!schemeName || !navText || !navDate || !Number.isFinite(nav) || nav < 0 || !parseNavDate(navDate)) {
        continue;
      }

      rows.push({
        schemeCode,
        isinDivPayoutOrGrowth: optionalField(fields[1]),
        isinDivReinvestment: optionalField(fields[2]),
        schemeName,
        plan: plan || null,
        option: option || null,
        amc,
        schemeGroup,
        category: categoryFromHeader(schemeGroup),
        nav,
        navDate,
        source: "AMFI",
      });
      if (rows.length > MAX_ROWS) throw new Error("AMFI row limit exceeded");
      continue;
    }

    // AMC names are standalone headings. Keep the last AMC across section
    // boundaries because AMFI may omit a repeated AMC heading in a later group.
    if (!line.includes(";")) amc = line;
  }

  return rows;
}
