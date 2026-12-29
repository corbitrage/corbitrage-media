const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export function toISODate(value) {
  const text = String(value || "").trim();
  let match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (match) {
    const day = Number(match[1]), month = Number(match[2]), year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? `${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}` : null;
  }
  match = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if (match) {
    const month = MONTHS.findIndex((item) => item.toLowerCase() === match[2].toLowerCase());
    if (month < 0) return null;
    const day = Number(match[1]), year = Number(match[3]);
    const date = new Date(Date.UTC(year, month, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day
      ? `${year}-${String(month + 1).padStart(2,"0")}-${String(day).padStart(2,"0")}` : null;
  }
  match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? text : null;
}

export function anniversaryDate(isoDate, years) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const targetYear = year - years;
  const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return `${targetYear}-${String(month).padStart(2,"0")}-${String(Math.min(day,lastDay)).padStart(2,"0")}`;
}

export function calculatePointToPointReturns(latestNav, latestDate, history, maxGapDays = 7) {
  const asOf = toISODate(latestDate);
  const current = Number(latestNav);
  if (!asOf || !Number.isFinite(current) || current <= 0 || !Array.isArray(history)) {
    return { "1Y": null, "3Y": null, "5Y": null };
  }
  const rows = history.map((item) => {
    const date = toISODate(item?.date);
    const nav = Number(item?.nav);
    return date && Number.isFinite(nav) && nav > 0 ? { date, nav } : null;
  }).filter(Boolean).sort((a,b) => a.date.localeCompare(b.date))
    // Keep the first NAV observation for each date; duplicate provider rows must not alter returns.
    .filter((row,index,all) => index === 0 || row.date !== all[index - 1].date);
  const result = {};
  for (const years of [1,3,5]) {
    const target = anniversaryDate(asOf, years);
    let base = null;
    for (const row of rows) if (row.date <= target && (!base || row.date > base.date)) base = row;
    if (!base) { result[`${years}Y`] = null; continue; }
    const gap = Math.round((Date.parse(target+"T00:00:00Z") - Date.parse(base.date+"T00:00:00Z")) / 86400000);
    const days = Math.round((Date.parse(asOf+"T00:00:00Z") - Date.parse(base.date+"T00:00:00Z")) / 86400000);
    if (gap > maxGapDays || days <= 0) { result[`${years}Y`] = null; continue; }
    const cagr = (Math.pow(current / base.nav, 365.25 / days) - 1) * 100;
    result[`${years}Y`] = Number.isFinite(cagr) ? Number(cagr.toFixed(2)) : null;
  }
  return result;
}
