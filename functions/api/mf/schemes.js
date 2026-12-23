import { parseAmfi } from "../../lib/amfi-parser.mjs";
import { qualityFor, compareNav } from "../../lib/mf-data-quality.mjs";

const MFAPI_URL = "https://api.mfapi.in/mf/latest";
const AMFI_URLS = ["https://portal.amfiindia.com/spages/NAVAll.txt", "https://www.amfiindia.com/spages/NAVAll.txt"];
const MAX_BYTES = 15 * 1024 * 1024;
const TIMEOUT_MS = 20000;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

async function boundedText(response, maxBytes) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("Source response exceeded size limit");
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error("Source response exceeded size limit");
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new Error("Source response exceeded size limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8").decode(bytes);
}

function isoFromMfapi(value) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value || "").trim());
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function providerCategory(value) {
  const v = String(value || "").toLowerCase();
  if (v.includes("equity")) return "Equity";
  if (v.includes("hybrid") || v.includes("balanced")) return "Hybrid";
  if (v.includes("index") || v.includes("etf") || v.includes("exchange traded")) return "Index / ETF";
  if (v.includes("debt") || v.includes("money market") || v.includes("liquid") || v.includes("overnight") || v.includes("gilt")) return "Debt";
  return "Other";
}

function providerRecord(row) {
  const schemeName = String(row.schemeName || "").trim();
  const schemeCode = String(row.schemeCode ?? "").trim();
  const nav = Number(row.nav);
  const navDate = String(row.date || "").trim();
  const navDateISO = isoFromMfapi(navDate);
  if (!schemeName || !/^\d{4,8}$/.test(schemeCode) || !Number.isFinite(nav) || nav < 0 || !navDateISO) return null;
  return {
    schemeCode, schemeName, amc: String(row.fundHouse || "").trim() || null,
    plan: null, option: null,
    category: providerCategory(row.schemeCategory || row.schemeType),
    schemeGroup: [row.schemeType, row.schemeCategory].filter(Boolean).join(" · ") || null,
    nav, navDate, navDateISO,
    isinDivPayoutOrGrowth: row.isinGrowth || null,
    isinDivReinvestment: row.isinDivReinvestment || null,
  };
}

async function getSource(url, accept) {
  const response = await fetch(url, {
    headers: { Accept: accept, "User-Agent": "Corbitrage-MF-Explorer/1.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return boundedText(response, MAX_BYTES);
}

async function getAmfiSource() {
  const errors = [];
  for (const url of AMFI_URLS) {
    try {
      return { text: await getSource(url, "text/plain, text/*;q=0.9"), url };
    } catch (error) {
      errors.push(`${url}: ${error instanceof Error ? error.message : "request failed"}`);
    }
  }
  throw new Error(errors.join("; "));
}

export async function onRequest({ request }) {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { Allow: "GET" });
  try {
    const [providerResult, amfiResult] = await Promise.allSettled([
      getSource(MFAPI_URL, "application/json"),
      getAmfiSource(),
    ]);
    if (providerResult.status !== "fulfilled") {
      return json({ error: "NAV data provider is temporarily unavailable", code: "MF_SOURCE_UNAVAILABLE" }, 502, { "Cache-Control": "no-store" });
    }

    const raw = JSON.parse(providerResult.value);
    const rawRows = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : null);
    if (!rawRows) return json({ error: "NAV provider returned an unexpected response format" }, 502, { "Cache-Control": "no-store" });

    const providerRows = rawRows.map(providerRecord).filter(Boolean);
    if (!providerRows.length) return json({ error: "NAV provider returned no valid scheme records" }, 502, { "Cache-Control": "no-store" });

    let amfiMap = new Map();
    let amfiStatus = "unavailable";
    let amfiError = null;
    if (amfiResult.status === "fulfilled") {
      try {
        const officialRows = parseAmfi(amfiResult.value.text);
        if (!officialRows.length) throw new Error("AMFI response contained no recognised eight-column NAV rows");
        amfiMap = new Map(officialRows.map((row) => [row.schemeCode, row]));
        amfiStatus = "available";
        var amfiSourceUrl = amfiResult.value.url;
      } catch (error) {
        amfiError = error instanceof Error ? error.message : "AMFI parse failed";
      }
    } else {
      amfiError = amfiResult.reason instanceof Error ? amfiResult.reason.message : "AMFI request failed";
    }

    const schemes = providerRows.map((provider) => {
      const official = amfiMap.get(provider.schemeCode);
      const reconciled = official ? {
        ...provider,
        schemeName: official.schemeName || provider.schemeName,
        amc: official.amc || provider.amc,
        plan: official.plan,
        option: official.option,
        category: official.category,
        schemeGroup: official.schemeGroup || provider.schemeGroup,
        isinDivPayoutOrGrowth: official.isinDivPayoutOrGrowth || provider.isinDivPayoutOrGrowth,
        isinDivReinvestment: official.isinDivReinvestment || provider.isinDivReinvestment,
        amfiNav: official.nav,
        amfiNavDate: official.navDate,
        verification: compareNav(provider, official),
      } : { ...provider, verification: "not_matched_to_current_amfi_extract" };
      return reconciled;
    });

    const latestNavDateISO = schemes.reduce((latest, s) => !latest || s.navDateISO > latest ? s.navDateISO : latest, null);
    for (const scheme of schemes) scheme.dataQuality = qualityFor(scheme, latestNavDateISO);

    const health = {
      provider: "MFapi.in",
      providerStatus: "available",
      amfiStatus,
      amfiCodeMatchedCount: schemes.filter((s) => s.verification !== "not_matched_to_current_amfi_extract").length,
      amfiMatchedCount: schemes.filter((s) => s.verification === "matched").length,
      amfiUnmatchedCount: schemes.filter((s) => s.verification === "not_matched_to_current_amfi_extract").length,
      navMismatchCount: schemes.filter((s) => s.verification === "nav_mismatch").length,
      dateMismatchCount: schemes.filter((s) => s.verification === "date_mismatch").length,
      zeroNavCount: schemes.filter((s) => s.dataQuality.status === "zero_nav").length,
      historicalCount: schemes.filter((s) => s.dataQuality.status === "historical").length,
      unspecifiedPlanCount: schemes.filter((s) => !s.plan).length,
      amfiError,
      amfiSourceUrl: amfiStatus === "available" ? amfiSourceUrl : null,
    };
    const latest = schemes.reduce((best, s) => !best || s.navDateISO > best.navDateISO ? s : best, null);
    return json({
      source: "MFapi.in",
      sourceUrl: MFAPI_URL,
      officialCrossCheck: "AMFI NAVAll.txt",
      officialCrossCheckUrl: amfiStatus === "available" ? amfiSourceUrl : null,
      sourceNote: amfiStatus === "available"
        ? "NAV values are sourced from MFapi.in and cross-checked by scheme code against the current AMFI NAV extract where a matching record exists. MFapi.in is a third-party API; verify important values with AMFI or the AMC."
        : "NAV values are sourced from MFapi.in. The official AMFI cross-check is temporarily unavailable; scheme metadata and values are not independently verified in this response.",
      fetchedAt: new Date().toISOString(),
      count: schemes.length,
      latestNavDate: latest?.navDate || null,
      health,
      schemes,
      disclaimer: "Mutual fund NAV is a published valuation, not an intraday price. A current NAV record does not establish scheme availability, suitability, or Corbitrage empanelment.",
    }, 200, { "Cache-Control": "public, max-age=120, s-maxage=300" });
  } catch {
    return json({ error: "Could not fetch or validate NAV data. Please retry shortly.", code: "MF_SOURCE_ERROR" }, 502, { "Cache-Control": "no-store" });
  }
}
