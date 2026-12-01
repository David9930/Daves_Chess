import { one } from '@/lib/db';
import { checkPassword, createSession } from '@/lib/auth';
import { body, err, json } from '@/lib/http';

export async function POST(req: Request) {
  const { username, password } = await body(req);
  if (typeof username !== 'string' || typeof password !== 'string') return err('Missing credentials');
  const u = await one('SELECT id, password_hash FROM users WHERE lower(username)=lower($1)', [username.trim()]);
  if (!u || !(await checkPassword(password, u.password_hash))) return err('Wrong username or password', 401);
  await createSession(u.id);
  return json({ ok: true });
}
