import { verifyOtp } from "../../lib/otp.js";
const H = { "Content-Type": "application/json", "Cache-Control": "no-store" };
export async function onRequestPost({ request, env }) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers: H });
  const text = await request.text();
  if (text.length > 500) return new Response(JSON.stringify({ error: "Payload too large" }), { status: 413, headers: H });
  let d; try { d = JSON.parse(text); } catch { return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: H }); }
  const r = await verifyOtp(env, { phone: d && d.phone, code: d && d.code });
  const headers = { ...H }; if (r.cookie) headers["Set-Cookie"] = r.cookie;
  return new Response(JSON.stringify(r.body), { status: r.status, headers });
}
