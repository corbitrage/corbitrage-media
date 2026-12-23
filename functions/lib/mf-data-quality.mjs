function isoDate(value) {
  const text = String(value || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (m) {
    const [year, month, day] = m.slice(1).map(Number);
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
      ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null;
  }
  m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if (m) {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const month = months.findIndex((name) => name.toLowerCase() === m[2].toLowerCase());
    if (month < 0) return null;
    const day = Number(m[1]), year = Number(m[3]);
    const d = new Date(Date.UTC(year, month, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month && d.getUTCDate() === day
      ? `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null;
  }
  m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (!m) return null;
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null;
}

export function compareNav(provider, official) {
  const providerNav = Number(provider.nav);
  const officialNav = Number(official.nav);
  if (!Number.isFinite(providerNav) || !Number.isFinite(officialNav)) return "invalid_nav";
  const providerDate = isoDate(provider.navDate);
  const officialDate = isoDate(official.navDate);
  if (!providerDate || !officialDate) return "invalid_date";
  if (providerDate !== officialDate) return "date_mismatch";
  return Math.abs(providerNav - officialNav) > 0.00001 ? "nav_mismatch" : "matched";
}

export function qualityFor(scheme, latestDateISO, historicalDays = 7) {
  if (Number(scheme.nav) === 0) return { status: "zero_nav", daysBehind: null, label: "Zero NAV — verify scheme status" };
  const latest = isoDate(latestDateISO);
  const current = isoDate(scheme.navDateISO);
  if (!latest || !current) return { status: "unknown_date", daysBehind: null, label: "NAV date could not be assessed" };
  const daysBehind = Math.max(0, Math.round((Date.parse(latest) - Date.parse(current)) / 86400000));
  if (daysBehind >= historicalDays) return { status: "historical", daysBehind, label: "Historical NAV record — verify current scheme data" };
  if (daysBehind > 0) return { status: "older_than_latest", daysBehind, label: "NAV date is older than the latest date in this provider dataset" };
  return { status: "latest", daysBehind: 0, label: "Latest NAV date in provider dataset" };
}
