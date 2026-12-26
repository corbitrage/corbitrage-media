import { verifyGoogle } from "../../lib/auth.js"; import { readJson, reply } from "./_h.js";
export async function onRequestPost({ request, env }) { const { d, err } = await readJson(request, 4500); if (err) return err; return reply(await verifyGoogle(env, { credential: d.credential })); }
