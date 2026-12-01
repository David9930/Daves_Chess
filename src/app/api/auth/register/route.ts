import { tx } from '@/lib/db';
import { createSession, hashPassword, validateCredentials } from '@/lib/auth';
import { body, err, json } from '@/lib/http';

export async function POST(req: Request) {
  const { token, username, password, email } = await body(req);
  const bad = validateCredentials(username, password);
  if (bad) return err(bad);
  if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email)) return err('Enter a valid email (used for move notifications)');
  const hash = await hashPassword(password);
  try {
    const id = await tx(async (c) => {
      const inv = (await c.query(
        'SELECT id FROM invites WHERE token=$1 AND used_by IS NULL AND NOT revoked AND expires_at > now() FOR UPDATE', [token])).rows[0];
      if (!inv) throw new Error('INVITE');
      const taken = (await c.query('SELECT 1 FROM users WHERE lower(username)=lower($1)', [username])).rowCount;
      if (taken) throw new Error('TAKEN');
      const u = (await c.query('INSERT INTO users (username, email, password_hash) VALUES ($1,$2,$3) RETURNING id',
        [username, email.trim(), hash])).rows[0];
      await c.query('UPDATE invites SET used_by=$2, used_at=now() WHERE id=$1', [inv.id, u.id]);
      return u.id as number;
    });
    await createSession(id);
    return json({ ok: true });
  } catch (e: any) {
    if (e.message === 'INVITE') return err('This invite link is invalid, used or expired', 410);
    if (e.message === 'TAKEN' || e.code === '23505') return err('That username is taken');
    throw e;
  }
}
