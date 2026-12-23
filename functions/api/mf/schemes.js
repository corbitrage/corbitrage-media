/**
 * AMFI NAV-backed scheme directory.
 * Fail-closed: requires both explicit environment flags after legal/source review.
 * No investor data, credentials, recommendations, or transactions are handled here.
 */
import { parseAmfi } from "../../lib/amfi-parser.mjs";

const SOURCE_URL = "https://www.amfiindia.com/spages/NAVAll.txt";
const MAX_BYTES = 8 * 1024 * 1024;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...headers },
  });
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

    // Read the stream with a hard byte cap instead of buffering an unbounded upstream body.
    if (!upstream.body) return json({ error: "AMFI source returned an empty body" }, 502, { "Cache-Control": "no-store" });
    const reader = upstream.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_BYTES) {
        await reader.cancel();
        return json({ error: "AMFI source exceeded size limit" }, 502, { "Cache-Control": "no-store" });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const schemes = parseAmfi(body);
    const latestNavDate = schemes.reduce((latest, scheme) => !latest || Date.parse(scheme.navDate) > Date.parse(latest) ? scheme.navDate : latest, null);
    if (!schemes.length) return json({ error: "AMFI response could not be validated" }, 502, { "Cache-Control": "no-store" });

    return json({
      source: "AMFI",
      sourceUrl: SOURCE_URL,
      fetchedAt: new Date().toISOString(),
      count: schemes.length,
      latestNavDate,
      schemes,
      disclaimer: "NAV and scheme identifiers are factual source data, not a recommendation. Verify current scheme documents and distribution authorisation before acting.",
    }, 200, { "Cache-Control": "public, max-age=300, s-maxage=900", "Access-Control-Allow-Origin": new URL(request.url).origin });
  } catch {
    return json({ error: "Could not fetch or validate the AMFI scheme data" }, 502, { "Cache-Control": "no-store" });
  }
}
