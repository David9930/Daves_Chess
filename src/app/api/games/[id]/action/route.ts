import { apiUser, body, err, json } from '@/lib/http';
import { gameAction, GameError, getGameState, type GameAction } from '@/lib/games';

const ACTIONS: GameAction[] = ['resign', 'offer_draw', 'accept_draw', 'decline_draw'];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await apiUser();
  if (u instanceof Response) return u;
  const id = (await params).id;
  const { action } = await body(req);
  if (!ACTIONS.includes(action)) return err('Unknown action');
  try {
    await gameAction(id, u, action);
    return json(await getGameState(id, u));
  } catch (e) {
    if (e instanceof GameError) return err(e.message, e.status);
    throw e;
  }
}
