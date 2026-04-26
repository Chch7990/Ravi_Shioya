import nodemailer, { type Transporter } from "nodemailer";

let cached: Transporter | null = null;
let cachedHash = "";

function envHash(): string {
  return [
    process.env.SMTP_HOST,
    process.env.SMTP_PORT,
    process.env.SMTP_USER,
    process.env.SMTP_PASS,
    process.env.SMTP_SECURE,
  ].join("|");
}

export function isSmtpConfigured(): boolean {
  return !!(
    process.env.SMTP_HOST &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
}

function getTransport(): Transporter | null {
  if (!isSmtpConfigured()) return null;
  const h = envHash();
  if (cached && cachedHash === h) return cached;
  const port = Number(process.env.SMTP_PORT) || 587;
  cached = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure:
      process.env.SMTP_SECURE === "true" ||
      process.env.SMTP_SECURE === "1" ||
      port === 465,
    auth: {
      user: process.env.SMTP_USER!,
      pass: process.env.SMTP_PASS!,
    },
  });
  cachedHash = h;
  return cached;
}

export async function sendOtpEmail(opts: {
  to: string;
  code: string;
  role: "user" | "admin";
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const t = getTransport();
  if (!t) return { ok: false, error: "SMTP not configured" };

  const from =
    process.env.SMTP_FROM ||
    `IL Digital Portal <${process.env.SMTP_USER}>`;

  const subject = `Your IL Portal sign-in code: ${opts.code}`;
  const text = `Your one-time sign-in code for IL Digital Portal is:\n\n${opts.code}\n\nIt expires in 5 minutes. If you did not request this, you can safely ignore this email.`;
  const html = `
<div style="font-family:Inter,Arial,sans-serif;background:#f1f5f9;padding:32px">
  <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
    <div style="background:linear-gradient(135deg,#1a3c5e,#2563a8);color:#fff;padding:28px;text-align:center">
      <div style="font-size:22px;font-weight:800;letter-spacing:.3px">IL Digital Portal</div>
      <div style="font-size:12px;opacity:.85;margin-top:4px">${opts.role === "admin" ? "Admin sign-in" : "User sign-in"}</div>
    </div>
    <div style="padding:28px;text-align:center">
      <div style="font-size:13px;color:#64748b;margin-bottom:14px">Use this one-time code to sign in:</div>
      <div style="font-family:monospace;font-size:34px;font-weight:800;color:#1a3c5e;letter-spacing:10px;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:14px 8px;margin:0 auto;display:inline-block">${opts.code}</div>
      <div style="font-size:12px;color:#64748b;margin-top:18px">This code expires in 5 minutes.<br/>If you did not request this, you can ignore this email.</div>
    </div>
    <div style="background:#f8fafc;color:#94a3b8;text-align:center;padding:14px;font-size:11px;border-top:1px solid #e2e8f0">
      Sent automatically by IL Digital Portal · Do not reply
    </div>
  </div>
</div>`.trim();

  try {
    await t.sendMail({ from, to: opts.to, subject, text, html });
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}
