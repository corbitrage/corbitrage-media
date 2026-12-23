/**
 * AMFI NAV-backed scheme directory.
 * Fail-closed: requires both explicit environment flags after legal/source review.
 * No investor data, credentials, recommendations, or transactions are handled here.
 */
const SOURCE_URL = "https://www.amfiindia.com/spages/NAVAll.txt";
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 50000;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers },
  });
}

function categoryFromHeader(header) {
  const h = header.toLowerCase();
  if (h.includes("equity")) return "Equity";
  if (h.includes("debt") || h.includes("money market") || h.includes("liquid")) return "Debt";
  if (h.includes("hybrid") || h.includes("balanced")) return "Hybrid";
  if (h.includes("index") || h.includes("etf")) return "Index / ETF";
  return "Other";
}

function parseAmfi(text) {
  const rows = [];
  let schemeGroup = "";
  let amc = "";
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const fields = line.split(";");
    if (fields.length >= 5 && /^\d{4,8}$/.test(fields[0].trim())) {
      const nav = Number(fields[4].trim());
      const schemeCode = fields[0].trim();
      const schemeName = (fields[3] || "").trim();
      const navDate = (fields[5] || "").trim();
      if (!schemeName || !Number.isFinite(nav) || nav < 0) continue;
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
    if (/^open ended schemes|^close ended schemes|^interval fund schemes/i.test(line)) {
      schemeGroup = line;
      continue;
    }
    if (line.includes(";")) continue;
    if (!/^scheme code/i.test(line) && !/^net asset value/i.test(line)) amc = line;
  }
  return rows;
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return json({ error: "Method not allowed" }, 405, { Allow: "GET" });
  if (env.MF_EXPLORER_ENABLED !== "true" || env.MF_DATA_REUSE_APPROVED !== "true") {
    return json({
      error: "Explorer data is not enabled",
      code: "MF_DATA_GATED",
      message: "Live scheme data remains disabled until source reuse permission and compliance approval are recorded.",
    }, 503, { "Cache-Control": "no-store" });
  }

  try {
    const upstream = await fetch(SOURCE_URL, {
      headers: { Accept: "text/plain", "User-Agent": "Corbitrage-MF-Explorer/0.1" },
      cf: { cacheTtl: 900, cacheEverything: true },
      signal: AbortSignal.timeout(20000),
    });
    if (!upstream.ok) return json({ error: "AMFI source unavailable" }, 502, { "Cache-Control": "no-store" });
    const declared = Number(upstream.headers.get("content-length") || 0);
    if (declared > MAX_BYTES) return json({ error: "AMFI source exceeded size limit" }, 502, { "Cache-Control": "no-store" });
    const body = await upstream.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BYTES) return json({ error: "AMFI source exceeded size limit" }, 502, { "Cache-Control": "no-store" });
    const schemes = parseAmfi(body);
    if (!schemes.length) return json({ error: "AMFI response could not be validated" }, 502, { "Cache-Control": "no-store" });
    return json({
      source: "AMFI",
      sourceUrl: SOURCE_URL,
      fetchedAt: new Date().toISOString(),
      count: schemes.length,
      schemes,
      disclaimer: "NAV and scheme identifiers are factual source data, not a recommendation. Verify current scheme documents and distribution authorisation before acting.",
    }, 200, { "Cache-Control": "public, max-age=300, s-maxage=900", "Access-Control-Allow-Origin": new URL(request.url).origin });
  } catch {
    return json({ error: "Could not fetch or validate the AMFI scheme data" }, 502, { "Cache-Control": "no-store" });
  }
}
