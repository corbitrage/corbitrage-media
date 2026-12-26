import { requestOtp } from "../../lib/otp.js";
const H = { "Content-Type": "application/json", "Cache-Control": "no-store" };
export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers: H });
  const text = await request.text();
  if (text.length > 1000) return new Response(JSON.stringify({ error: "Payload too large" }), { status: 413, headers: H });
  let d; try { d = JSON.parse(text); } catch { return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: H }); }
  if (!d || typeof d !== "object") return new Response(JSON.stringify({ error: "Invalid payload" }), { status: 400, headers: H });
  if (typeof d.website === "string" && d.website) return new Response(JSON.stringify({ ok: true }), { status: 200, headers: H }); // honeypot
  const r = await requestOtp(env, { phone: d.phone, consent: d.consent, ip: request.headers.get("CF-Connecting-IP") || "0" });
  return new Response(JSON.stringify(r.body), { status: r.status, headers: H });
}
