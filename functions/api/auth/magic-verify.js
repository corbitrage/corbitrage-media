import { verifyLink } from "../../lib/auth.js"; import { readJson, reply } from "./_h.js";
export async function onRequestPost({ request, env }) { const { d, err } = await readJson(request, 500); if (err) return err; return reply(await verifyLink(env, { token: d.token })); }
