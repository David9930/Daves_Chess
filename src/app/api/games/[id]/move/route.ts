import { apiUser, body, err, json } from '@/lib/http';
import { GameError, getGameState, makeMove } from '@/lib/games';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  const id = (await params).id;
  const { from, to, promotion, ply } = await body(req);
  if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return err('Bad squares');
  if (promotion != null && !['q', 'r', 'b', 'n'].includes(promotion)) return err('Bad promotion');
  try {
    await makeMove(id, u, { from, to, promotion, ply: typeof ply === 'number' ? ply : undefined });
    return json(await getGameState(id, u));
  } catch (e) {
    if (e instanceof GameError) return err(e.message, e.status);
    throw e;
  }
}
