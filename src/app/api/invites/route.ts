import { query, one } from '@/lib/db';
import { randomToken } from '@/lib/auth';
import { apiUser, appUrl, body, err, json } from '@/lib/http';
import { sendEmail } from '@/lib/email';

const INVITE_DAYS = 14;

export async function GET() {
  const u = await apiUser();
  if (u instanceof Response) return u;
  if (!u.is_admin) return err('Admins only', 403);
  const rows = await query(
    `SELECT i.id, i.token, i.email, i.note, i.expires_at, i.used_at, i.revoked, i.created_at, u.username AS used_by
     FROM invites i LEFT JOIN users u ON u.id=i.used_by ORDER BY i.created_at DESC LIMIT 100`);
  return json(rows.map((r) => ({ ...r, url: `${appUrl()}/invite/${r.token}` })));
}

export async function POST(req: Request) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  if (!u.is_admin) return err('Admins only', 403);
  const { email, note } = await body(req);
  const em = typeof email === 'string' && email.trim() ? email.trim() : null;
  if (em && !/^\S+@\S+\.\S+$/.test(em)) return err('Invalid email');
  const token = randomToken(18);
  const inv = await one(
    `INSERT INTO invites (token, created_by, email, note, expires_at) VALUES ($1,$2,$3,$4, now() + interval '${INVITE_DAYS} days') RETURNING id`,
    [token, u.id, em, typeof note === 'string' ? note.slice(0, 200) : null]);
  const url = `${appUrl()}/invite/${token}`;
  let emailed = false;
  if (em) {
    emailed = await sendEmail({
      to: em,
      subject: `${u.username} invited you to play chess`,
      text: `${u.username} has invited you to play chess on Dave's Chess.\n\nCreate your account here (link expires in ${INVITE_DAYS} days):\n${url}`,
    });
  }
  return json({ id: inv.id, url, emailed });
}
