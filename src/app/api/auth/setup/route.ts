import { one, tx } from '@/lib/db';
import { createSession, hashPassword, validateCredentials } from '@/lib/auth';
import { body, err, json } from '@/lib/http';

export async function POST(req: Request) {
  const { username, password, email, setupToken } = await body(req);
  const need = process.env.ADMIN_SETUP_TOKEN;
  if (need && setupToken !== need) return err('Invalid setup token', 403);
  const bad = validateCredentials(username, password);
  if (bad) return err(bad);
  const hash = await hashPassword(password);
  const user = await tx(async (c) => {
    await c.query('LOCK TABLE users IN EXCLUSIVE MODE');
    const n = await c.query('SELECT 1 FROM users LIMIT 1');
    if (n.rowCount) return null;
    const r = await c.query('INSERT INTO users (username, email, password_hash, is_admin) VALUES ($1,$2,$3,true) RETURNING id',
      [username, typeof email === 'string' && email.trim() ? email.trim() : null, hash]);
    return r.rows[0];
  });
  if (!user) return err('Setup already completed', 409);
  await createSession(user.id);
  return json({ ok: true });
}

export async function GET() {
  const any = await one('SELECT 1 FROM users LIMIT 1');
  return json({ needsSetup: !any });
}
