function isoDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!m) return null;
  const [year, month, day] = m.slice(1).map(Number);
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d : null;
}

export function compareNav(provider, official) {
  const providerNav = Number(provider.nav);
  const officialNav = Number(official.nav);
  if (!Number.isFinite(providerNav) || !Number.isFinite(officialNav)) return "invalid_nav";
  if (provider.navDate !== official.navDate) return "date_mismatch";
  return Math.abs(providerNav - officialNav) > 0.00001 ? "nav_mismatch" : "matched";
}

export function qualityFor(scheme, latestDateISO, historicalDays = 7) {
  if (Number(scheme.nav) === 0) return { status: "zero_nav", daysBehind: null, label: "Zero NAV — verify scheme status" };
  const latest = isoDate(latestDateISO);
  const current = isoDate(scheme.navDateISO);
  if (!latest || !current) return { status: "unknown_date", daysBehind: null, label: "NAV date could not be assessed" };
  const daysBehind = Math.max(0, Math.round((latest.getTime() - current.getTime()) / 86400000));
  if (daysBehind >= historicalDays) return { status: "historical", daysBehind, label: "Historical NAV record — verify current scheme data" };
  if (daysBehind > 0) return { status: "older_than_latest", daysBehind, label: "NAV date is older than the latest date in this provider dataset" };
  return { status: "latest", daysBehind: 0, label: "Latest NAV date in provider dataset" };
}
