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

function isoDate(value) {
  const text = String(value || "").trim();
  let m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(text);
  if (m) {
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const month = months.findIndex((name) => name.toLowerCase() === m[2].toLowerCase());
    if (month < 0) return null;
    const day = Number(m[1]), year = Number(m[3]);
    const date = new Date(Date.UTC(year, month, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  if (!m) return null;
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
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

function providerRecord(row) {
  const schemeCode = String(row.schemeCode ?? "").trim();
  const nav = Number(row.nav);
  const navDate = String(row.date || "").trim();
  if (!/^\d{4,8}$/.test(schemeCode) || !Number.isFinite(nav) || nav < 0 || !isoDate(navDate)) return null;
  return { schemeCode, nav, navDate };
}

export async function onRequest({ request }) {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { Allow: "GET" });
  try {
    const [amfiResult, providerResult] = await Promise.allSettled([
      getAmfiSource(),
      getSource(MFAPI_URL, "application/json"),
    ]);
    if (amfiResult.status !== "fulfilled") {
      return json({ error: "Official AMFI NAV feed is temporarily unavailable. Unverified fallback NAVs are not being published.", code: "AMFI_SOURCE_UNAVAILABLE" }, 502, { "Cache-Control": "no-store" });
    }

    const officialRows = parseAmfi(amfiResult.value.text);
    if (!officialRows.length) {
      return json({ error: "Official AMFI feed returned no recognised NAV records.", code: "AMFI_DATA_INVALID" }, 502, { "Cache-Control": "no-store" });
    }

    let providerMap = new Map();
    let providerStatus = "unavailable";
    let providerError = null;
    if (providerResult.status === "fulfilled") {
      try {
        const raw = JSON.parse(providerResult.value);
        const rawRows = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : null);
        if (!rawRows) throw new Error("Unexpected MFapi response format");
        providerMap = new Map(rawRows.map(providerRecord).filter(Boolean).map((row) => [row.schemeCode, row]));
        providerStatus = "available";
      } catch (error) {
        providerError = error instanceof Error ? error.message : "MFapi response parse failed";
      }
    } else {
      providerError = providerResult.reason instanceof Error ? providerResult.reason.message : "MFapi request failed";
    }

    const schemes = officialRows.map((official) => {
      const provider = providerMap.get(String(official.schemeCode));
      const verification = provider ? compareNav(provider, official) : "not_matched_to_mfapi";
      return {
        ...official,
        nav: Number(official.nav),
        navDateISO: isoDate(official.navDate),
        navSource: "AMFI",
        providerNav: provider?.nav ?? null,
        providerNavDate: provider?.navDate ?? null,
        verification,
      };
    });

    const latestNavDateISO = schemes.reduce((latest, scheme) => !latest || scheme.navDateISO > latest ? scheme.navDateISO : latest, null);
    for (const scheme of schemes) scheme.dataQuality = qualityFor(scheme, latestNavDateISO);

    const health = {
      primarySource: "AMFI",
      primaryStatus: "available",
      primaryRecordCount: schemes.length,
      provider: "MFapi.in",
      providerStatus,
      providerCodeMatchedCount: schemes.filter((s) => s.verification !== "not_matched_to_mfapi").length,
      providerExactMatchedCount: schemes.filter((s) => s.verification === "matched").length,
      providerUnmatchedCount: schemes.filter((s) => s.verification === "not_matched_to_mfapi").length,
      navMismatchCount: schemes.filter((s) => s.verification === "nav_mismatch").length,
      dateMismatchCount: schemes.filter((s) => s.verification === "date_mismatch").length,
      zeroNavCount: schemes.filter((s) => s.dataQuality.status === "zero_nav").length,
      historicalCount: schemes.filter((s) => s.dataQuality.status === "historical").length,
      unspecifiedPlanCount: schemes.filter((s) => !s.plan).length,
      providerError,
      amfiSourceUrl: amfiResult.value.url,
    };
    const latest = schemes.reduce((best, scheme) => !best || scheme.navDateISO > best.navDateISO ? scheme : best, null);
    return json({
      source: "AMFI",
      sourceUrl: amfiResult.value.url,
      secondarySource: "MFapi.in",
      secondarySourceUrl: MFAPI_URL,
      sourceNote: "Displayed NAV, reported date, AMC, scheme group, category, plan and option are taken from the official AMFI NAV extract. MFapi.in is used only as a secondary comparison source; discrepancies are flagged. A scheme's presence in this directory does not establish scheme status, suitability or Corbitrage empanelment.",
      fetchedAt: new Date().toISOString(),
      count: schemes.length,
      latestNavDate: latest?.navDate || null,
      health,
      schemes,
      disclaimer: "Mutual fund NAV is a published valuation, not an intraday price. Verify scheme documents and current status with the AMC.",
    }, 200, { "Cache-Control": "public, max-age=120, s-maxage=300" });
  } catch {
    return json({ error: "Could not fetch or validate the official AMFI NAV data. Please retry shortly.", code: "MF_SOURCE_ERROR" }, 502, { "Cache-Control": "no-store" });
  }
}
