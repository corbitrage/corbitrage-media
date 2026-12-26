import { readSession } from "../../lib/otp.js";
export async function onRequestGet({ request, env }) {
  const s = env.OTP_ENABLED === "true" ? await readSession(env, request.headers.get("Cookie")) : null;
  return new Response(JSON.stringify({ loggedIn: Boolean(s) }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
