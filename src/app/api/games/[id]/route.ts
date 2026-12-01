import { apiUser, err, json } from '@/lib/http';
import { getGameState } from '@/lib/games';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  const s = await getGameState((await params).id, u);
  return s ? json(s) : err('Game not found', 404);
}
