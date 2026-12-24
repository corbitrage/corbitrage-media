/**
 * Zoho CPaaS transactional email adapter (formerly ZeptoMail).
 * Uses the email channel's Send Mail token. Never call from browser code.
 */
function required(value, name) {
  if (typeof value !== "string" || !value.trim()) throw new Error(name + " is not configured");
  return value.trim();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

export function buildMagicLinkEmail({ recipient, link, fromAddress, fromName = "Corbitrage" }) {
  const to = required(recipient, "recipient");
  const safeLink = required(link, "magic link");
  const from = required(fromAddress, "sender address");
  let parsed;
  try { parsed = new URL(safeLink); } catch { throw new Error("Magic link must be an absolute URL"); }
  if (parsed.protocol !== "https:") throw new Error("Magic link must use HTTPS");

  const safeName = escapeHtml(fromName);
  const safeUrl = escapeHtml(safeLink);
  const text = [
    "Sign in to Corbitrage",
    "",
    "Use the link below to securely sign in. It expires in 10 minutes and can be used only once.",
    safeLink,
    "",
    "If you did not request this link, you can ignore this email.",
    "This is an account-security email, not a marketing subscription.",
  ].join("\n");
  const html = [
    '<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033;line-height:1.6">',
    '<h2>Sign in to Corbitrage</h2>',
    '<p>Use the button below to securely sign in. This link expires in <strong>10 minutes</strong> and can be used only once.</p>',
    '<p><a href="' + safeUrl + '" style="display:inline-block;padding:12px 20px;background:#172033;color:#fff;text-decoration:none;border-radius:6px">Sign in securely</a></p>',
    '<p>If the button does not work, copy this link into your browser:<br><a href="' + safeUrl + '">' + safeUrl + '</a></p>',
    '<p>If you did not request this link, you can ignore this email.</p>',
    '<hr><small>' + safeName + ' · Account security notification</small>',
    '</div>',
  ].join("");
  return {
    from: { address: from, name: fromName },
    to: [{ email_address: { address: to } }],
    subject: "Your Corbitrage sign-in link",
    textbody: text,
    htmlbody: html,
  };
}

export async function sendMagicLinkEmail({
  env, recipient, link, fetchImpl = fetch,
}) {
  const token = required(env.ZEPTOMAIL_SEND_MAIL_TOKEN, "ZEPTOMAIL_SEND_MAIL_TOKEN");
  const endpoint = required(env.ZOHO_CPAAS_EMAIL_API_URL, "ZOHO_CPAAS_EMAIL_API_URL");
  const payload = buildMagicLinkEmail({
    recipient,
    link,
    fromAddress: env.ZEPTOMAIL_FROM_ADDRESS,
    fromName: env.ZEPTOMAIL_FROM_NAME || "Corbitrage",
  });

  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: token,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    // Do not expose provider response bodies, which may contain sensitive data.
    throw new Error("Transactional email provider rejected the request (HTTP " + response.status + ")");
  }
  return { accepted: true };
}
