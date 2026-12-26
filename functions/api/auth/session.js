import { readSession } from "../../lib/otp.js";
export async function onRequestGet({ request, env }) {
  const enabled = env.AUTH_ENABLED === "true";
  const s = enabled ? await readSession(env, request.headers.get("Cookie")) : null;
  return new Response(JSON.stringify({ enabled, googleClientId: enabled ? env.GOOGLE_CLIENT_ID || null : null, loggedIn: Boolean(s) }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
