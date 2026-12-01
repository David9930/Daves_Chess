import { query } from '@/lib/db';
import { apiUser, err, json } from '@/lib/http';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  if (!u.is_admin) return err('Admins only', 403);
  await query('UPDATE invites SET revoked=true WHERE id=$1 AND used_by IS NULL', [Number((await params).id)]);
  return json({ ok: true });
}
