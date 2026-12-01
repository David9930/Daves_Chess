import { requireUser } from '@/lib/auth';
import { query } from '@/lib/db';
import NewGameClient from '@/components/NewGameClient';

export const dynamic = 'force-dynamic';

export default async function NewGame() {
  const u = await requireUser();
  const users = await query<{ id: number; username: string }>('SELECT id, username FROM users WHERE id<>$1 ORDER BY lower(username)', [u.id]);
  return <NewGameClient opponents={users} isAdmin={u.is_admin} />;
}
