export const H = { "Content-Type": "application/json", "Cache-Control": "no-store" };
export async function readJson(request, max) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return { err: new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers: H }) };
  const text = await request.text();
  if (text.length > max) return { err: new Response(JSON.stringify({ error: "Payload too large" }), { status: 413, headers: H }) };
  try { const d = JSON.parse(text); if (d && typeof d === "object") return { d }; } catch {}
  return { err: new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: H }) };
}
export function reply(r) { const h = { ...H }; if (r.cookie) h["Set-Cookie"] = r.cookie; return new Response(JSON.stringify(r.body), { status: r.status, headers: h }); }
