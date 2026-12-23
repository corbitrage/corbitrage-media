import { parseAmfi } from "../../lib/amfi-parser.mjs";
import { calculatePointToPointReturns, toISODate } from "../../lib/mf-returns.mjs";

const AMFI_URLS = ["https://portal.amfiindia.com/spages/NAVAll.txt", "https://www.amfiindia.com/spages/NAVAll.txt"];
const MFAPI_LATEST = "https://api.mfapi.in/mf/latest";
const MAX_BYTES = 15 * 1024 * 1024;
const TIMEOUT_MS = 20000;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type":"application/json; charset=utf-8", "X-Content-Type-Options":"nosniff", ...headers } });
}

async function readBounded(response) {
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) throw new Error("Source response exceeded size limit");
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BYTES) throw new Error("Source response exceeded size limit");
  return text;
}

async function cachedText(url, ttlSeconds) {
  const cache = caches.default;
  const key = new Request(url, { method:"GET" });
  const hit = await cache.match(key);
  if (hit) return hit.text();
  const response = await fetch(url, { headers:{ Accept: url.includes("mfapi") ? "application/json" : "text/plain", "User-Agent":"Corbitrage-MF-Explorer/1.0" }, signal:AbortSignal.timeout(TIMEOUT_MS), cf:{ cacheTtl:ttlSeconds, cacheEverything:true } });
  if (!response.ok) throw new Error(`Source HTTP ${response.status}`);
  const text = await readBounded(response);
  await cache.put(key, new Response(text, { headers:{ "Cache-Control":`public, max-age=${ttlSeconds}`, "Content-Type":"text/plain; charset=utf-8" } }));
  return text;
}

async function amfiText() {
  let lastError;
  for (const url of AMFI_URLS) {
    try { return { text:await cachedText(url, 300), url }; }
    catch (error) { lastError = error; }
  }
  throw lastError || new Error("AMFI unavailable");
}

async function mfapiCatalog() {
  const text = await cachedText(MFAPI_LATEST, 3600);
  const raw = JSON.parse(text);
  if (!Array.isArray(raw)) throw new Error("MFapi latest catalogue format invalid");
  return raw;
}

export async function onRequest({ request }) {
  if (request.method !== "GET") return json({ error:"Method not allowed" }, 405, { Allow:"GET" });
  const url = new URL(request.url);
  const schemeCode = url.searchParams.get("schemeCode") || "";
  if (!/^\\d{4,8}$/.test(schemeCode)) return json({ error:"A valid AMFI scheme code is required.", code:"INVALID_SCHEME_CODE" }, 400);
  try {
    const { text:amfiTextValue } = await amfiText();
    const amfiScheme = parseAmfi(amfiTextValue).find((item) => item.schemeCode === schemeCode);
    if (!amfiScheme) return json({ error:"Scheme not found in the current AMFI NAV extract.", code:"SCHEME_NOT_FOUND" }, 404, { "Cache-Control":"public, max-age=300" });
    if (!/growth/i.test(amfiScheme.option || "")) {
      return json({ schemeCode, available:false, reason:"Growth-option historical returns are currently supported only for Growth options. IDCW returns require distribution-adjusted total-return treatment.", returns:{ "1Y":null, "3Y":null, "5Y":null }, source:"MFapi.in" }, 200, { "Cache-Control":"public, max-age=3600" });
    }
    const isin = String(amfiScheme.isinDivPayoutOrGrowth || "").trim().toUpperCase();
    if (!/^IN[A-Z0-9]{10,}$/.test(isin)) {
      return json({ schemeCode, available:false, reason:"AMFI did not provide a usable Growth ISIN for this record.", returns:{ "1Y":null, "3Y":null, "5Y":null }, source:"MFapi.in" }, 200, { "Cache-Control":"public, max-age=3600" });
    }
    const catalog = await mfapiCatalog();
    const matches = catalog.filter((item) => String(item.isinGrowth || "").trim().toUpperCase() === isin);
    if (matches.length !== 1) {
      return json({ schemeCode, available:false, reason:matches.length ? "The historical source returned an ambiguous ISIN match." : "No exact Growth ISIN match was found in the historical source.", returns:{ "1Y":null, "3Y":null, "5Y":null }, source:"MFapi.in" }, 200, { "Cache-Control":"public, max-age=3600" });
    }
    const provider = matches[0];
    const providerDate = toISODate(provider.date);
    const officialDate = toISODate(amfiScheme.navDate);
    const providerNav = Number(provider.nav), officialNav = Number(amfiScheme.nav);
    if (!providerDate || providerDate !== officialDate || !Number.isFinite(providerNav) || Math.abs(providerNav-officialNav) > 0.00005) {
      return json({ schemeCode, available:false, reason:"The historical source's latest NAV/date does not reconcile to the official AMFI record. Returns are withheld.", returns:{ "1Y":null, "3Y":null, "5Y":null }, source:"MFapi.in", checkedAgainst:"AMFI" }, 200, { "Cache-Control":"public, max-age=1800" });
    }
    const endDate = officialDate;
    const [year,month,day] = endDate.split("-").map(Number);
    const start = new Date(Date.UTC(year-5,month-1,day));
    start.setUTCDate(start.getUTCDate()-7);
    const startDate = start.toISOString().slice(0,10);
    const historyUrl = `https://api.mfapi.in/mf/${encodeURIComponent(provider.schemeCode)}?startDate=${startDate}&endDate=${endDate}`;
    const historyText = await cachedText(historyUrl, 21600);
    const historyResponse = JSON.parse(historyText);
    if (historyResponse.status !== "SUCCESS" || !Array.isArray(historyResponse.data)) throw new Error("Historical NAV response invalid");
    const historyIsin = String(historyResponse.meta?.isin_growth || "").trim().toUpperCase();
    if (historyIsin !== isin) throw new Error("Historical NAV ISIN did not match AMFI");
    const returns = calculatePointToPointReturns(amfiScheme.nav, amfiScheme.navDate, historyResponse.data);
    return json({
      schemeCode, available:Object.values(returns).some((value) => value !== null), returns,
      asOfDate:amfiScheme.navDate, plan:amfiScheme.plan, option:amfiScheme.option,
      source:"MFapi.in", sourceNote:"Historical NAVs are from MFapi.in and matched to the AMFI Growth ISIN. Latest NAV is from AMFI. CAGR uses the latest AMFI NAV and the last available historical NAV on or before each anniversary date; periods with a date gap over 7 days are withheld.",
      checkedAgainst:"AMFI", historyRecords:historyResponse.data.length,
    }, 200, { "Cache-Control":"public, max-age=3600, s-maxage=21600" });
  } catch (error) {
    return json({ schemeCode, available:false, error:"Historical returns are temporarily unavailable.", code:"HISTORICAL_NAV_UNAVAILABLE" }, 502, { "Cache-Control":"no-store" });
  }
}
