import { requestLink } from "../../lib/auth.js"; import { readJson, reply } from "./_h.js";
export async function onRequestPost({ request, env }) {
  const { d, err } = await readJson(request, 1000); if (err) return err;
  if (typeof d.website === "string" && d.website) return reply({ status: 200, body: { ok: true } }); // honeypot
  return reply(await requestLink(env, { email: d.email, consent: d.consent, ip: request.headers.get("CF-Connecting-IP") || "0" }));
}
