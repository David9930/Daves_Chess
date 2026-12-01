import { apiUser, body, err, json } from '@/lib/http';
import { createGame, GameError, listGames } from '@/lib/games';
import { isPieceSet } from '@/lib/pieceSets';

export async function GET() {
  const u = await apiUser();
  if (u instanceof Response) return u;
  return json(await listGames(u));
}

export async function POST(req: Request) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  const { opponentId, color, pieceSet } = await body(req);
  if (!isPieceSet(pieceSet)) return err('Pick a piece set');
  if (!['w', 'b', 'random'].includes(color)) return err('Pick a colour');
  try {
    const id = await createGame(u, { opponentId: Number(opponentId), color, pieceSet });
    return json({ id });
  } catch (e) {
    if (e instanceof GameError) return err(e.message, e.status);
    throw e;
  }
}
