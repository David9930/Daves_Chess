import { one, query } from '@/lib/db';
import { checkPassword, hashPassword } from '@/lib/auth';
import { apiUser, body, err, json } from '@/lib/http';

export async function POST(req: Request) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  const { email, notifyEmail, currentPassword, newPassword } = await body(req);
  if (typeof email === 'string') {
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return err('Invalid email');
    await query('UPDATE users SET email=$2 WHERE id=$1', [u.id, email.trim() || null]);
  }
  if (typeof notifyEmail === 'boolean') await query('UPDATE users SET notify_email=$2 WHERE id=$1', [u.id, notifyEmail]);
  if (newPassword) {
    if (typeof newPassword !== 'string' || newPassword.length < 8) return err('New password must be at least 8 characters');
    const row = await one('SELECT password_hash FROM users WHERE id=$1', [u.id]);
    if (!(await checkPassword(String(currentPassword || ''), row.password_hash))) return err('Current password is wrong', 403);
    await query('UPDATE users SET password_hash=$2 WHERE id=$1', [u.id, await hashPassword(newPassword)]);
    await query('DELETE FROM sessions WHERE user_id=$1 AND expires_at < now()', [u.id]);
  }
  return json({ ok: true });
}
