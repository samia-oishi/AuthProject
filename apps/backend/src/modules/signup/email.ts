import nodemailer from 'nodemailer';
import { env } from '@/shared/env';
import type { EmailTemplate } from '@/shared/database/schema';

/**
 * nodemailer talks SMTP (the protocol mail servers use).
 * In development it talks to Mailpit (docker-compose.yml), which catches every email and shows
 * it at http://localhost:8025 — nothing ever reaches a real inbox.
 * For real emails later, only the SMTP_* values in .env change (e.g. to Resend, Postmark, SES…).
 */
const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465, // port 465 is encrypted from the start; the others switch to it (STARTTLS)
  requireTLS: Boolean(env.SMTP_USER), // a real account: never send its password unencrypted. Mailpit has no TLS.
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

export type RenderedEmail = { subject: string; text: string; html: string };

export async function sendMail(to: string, email: RenderedEmail): Promise<void> {
  await transporter.sendMail({ from: env.MAIL_FROM, to, ...email });
}

// ───────────────────────── the text of each email ─────────────────────────

/**
 * Makes text safe to put inside HTML. Without it, a value like "<script>…" would become real HTML.
 * Use it on anything that could come from a user.
 */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** The email with the sign-up code. payload = { code: '123456', expiresAt: '2026-…' } */
export function renderSignupOtp(payload: Record<string, unknown>): RenderedEmail {
  const code = escapeHtml(String(payload.code));
  return {
    subject: `Your AuthProject code: ${code}`,
    text: `Your verification code is ${code}.\nIt expires in 10 minutes.\n\nIf you didn't try to sign up, you can ignore this email.`,
    html: `<p>Your verification code is</p><p style="font-size:28px;letter-spacing:4px"><strong>${code}</strong></p><p>It expires in 10 minutes.</p><p>If you didn't try to sign up, you can ignore this email.</p>`,
  };
}

/**
 * template name (stored in email_outbox.template) → function that builds the email.
 * `Record<EmailTemplate, …>` makes TypeScript complain if you add a template name and forget it here.
 */
export const TEMPLATES: Record<EmailTemplate, (payload: Record<string, unknown>) => RenderedEmail> = {
  signup_otp: renderSignupOtp,
};

/** Emails that contain a code. If the code expired before we could send it, we don't send it. */
export const OTP_TEMPLATES: ReadonlySet<EmailTemplate> = new Set(['signup_otp']);
