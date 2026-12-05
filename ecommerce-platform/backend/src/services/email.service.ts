import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env.js';
/** Email abstraction. With SMTP_HOST blank, messages are logged (and kept in `outbox` for tests/dev). */
export const outbox: { to: string; subject: string; text: string; html?: string }[] = [];
let transporter: Transporter | null = null;
function getTransport() {
  if (!env.smtp.host) return null;
  transporter ??= nodemailer.createTransport({ host: env.smtp.host, port: env.smtp.port, secure: env.smtp.port === 465, auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.password } : undefined });
  return transporter;
}
export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  const t = getTransport();
  if (!t) {
    outbox.push({ to, subject, text, html }); if (outbox.length > 200) outbox.shift();
    if (!env.isTest) console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
    return;
  }
  try { await t.sendMail({ from: env.smtp.sender, to, subject, text, html: html ?? text.replace(/\n/g, '<br>') }); }
  catch (e) { console.error('[email] failed', (e as Error).message); }
}
