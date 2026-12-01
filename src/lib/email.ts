import 'server-only';
import { appUrl } from './http';

type Mail = { to: string; subject: string; text: string };

export async function sendEmail({ to, subject, text }: Mail): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email:dev] to=${to} subject="${subject}"\n${text}`);
    return true;
  }
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5">${text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/(https?:\/\/\S+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>')}</div>`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || "Dave's Chess <onboarding@resend.dev>", to, subject, text, html }),
    });
    if (!r.ok) console.error('[email] Resend error', r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.error('[email] send failed', e);
    return false;
  }
}

export const gameLink = (id: string) => `${appUrl()}/games/${id}`;
