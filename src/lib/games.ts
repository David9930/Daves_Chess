import 'server-only';
import crypto from 'node:crypto';
import { Chess } from 'chess.js';
import type pg from 'pg';
import { one, query, tx } from './db';
import type { User } from './auth';
import { sendEmail, gameLink } from './email';
import { isPresent, publish } from './realtime';

export type GameRow = {
  id: string; white_id: number; black_id: number; created_by: number; piece_set: string; status: string;
  result: string | null; termination: string | null; fen: string; draw_offer_by: number | null;
  created_at: Date; updated_at: Date;
};

export type GameState = {
  id: string;
  white: { id: number; username: string };
  black: { id: number; username: string };
  you: 'w' | 'b' | null;
  pieceSet: string;
  status: string;
  result: string | null;
  termination: string | null;
  fen: string;
  moves: string[];
  drawOfferBy: 'w' | 'b' | null;
  opponentOnline: boolean;
  updatedAt: string;
  createdAt: string;
};

export function newGameId() {
  return crypto.randomBytes(9).toString('base64url');
}

export async function getGameState(id: string, viewer: User): Promise<GameState | null> {
  const g = await one<GameRow & { white_name: string; black_name: string }>(
    `SELECT g.*, w.username AS white_name, b.username AS black_name FROM games g
     JOIN users w ON w.id=g.white_id JOIN users b ON b.id=g.black_id WHERE g.id=$1`, [id]);
  if (!g) return null;
  if (g.white_id !== viewer.id && g.black_id !== viewer.id && !viewer.is_admin) return null;
  const moves = await query<{ san: string }>('SELECT san FROM moves WHERE game_id=$1 ORDER BY ply', [id]);
  const you = g.white_id === viewer.id ? 'w' : g.black_id === viewer.id ? 'b' : null;
  const oppId = you === 'w' ? g.black_id : g.white_id;
  return {
    id: g.id,
    white: { id: g.white_id, username: g.white_name },
    black: { id: g.black_id, username: g.black_name },
    you,
    pieceSet: g.piece_set,
    status: g.status,
    result: g.result,
    termination: g.termination,
    fen: g.fen,
    moves: moves.map((m) => m.san),
    drawOfferBy: g.draw_offer_by == null ? null : g.draw_offer_by === g.white_id ? 'w' : 'b',
    opponentOnline: you ? isPresent(g.id, oppId) : false,
    updatedAt: new Date(g.updated_at).toISOString(),
    createdAt: new Date(g.created_at).toISOString(),
  };
}

async function lockGame(c: pg.PoolClient, id: string) {
  const r = await c.query<GameRow>('SELECT * FROM games WHERE id=$1 FOR UPDATE', [id]);
  return r.rows[0] ?? null;
}

class GameError extends Error { constructor(msg: string, public status = 400) { super(msg); } }
export { GameError };

function outcome(chess: Chess): { result: string; termination: string } | null {
  if (chess.isCheckmate()) return { result: chess.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  if (chess.isStalemate()) return { result: '1/2-1/2', termination: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', termination: 'insufficient' };
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', termination: 'threefold' };
  if (chess.isDrawByFiftyMoves()) return { result: '1/2-1/2', termination: 'fifty-move' };
  return null;
}

export const TERMINATION_TEXT: Record<string, string> = {
  checkmate: 'checkmate', resignation: 'resignation', stalemate: 'stalemate', threefold: 'threefold repetition',
  'fifty-move': 'the 50-move rule', insufficient: 'insufficient material', agreement: 'agreement',
};

async function notify(userId: number, subject: string, text: string, gameId?: string) {
  const u = await one<{ email: string | null; notify_email: boolean }>('SELECT email, notify_email FROM users WHERE id=$1', [userId]);
  if (!u?.email || !u.notify_email) return;
  if (gameId && isPresent(gameId, userId)) return; // they're watching the game live
  await sendEmail({ to: u.email, subject, text });
}

export async function makeMove(id: string, user: User, input: { from: string; to: string; promotion?: string; ply?: number }) {
  const res = await tx(async (c) => {
    const g = await lockGame(c, id);
    if (!g) throw new GameError('Game not found', 404);
    if (g.status !== 'active') throw new GameError('Game is over');
    const color = g.white_id === user.id ? 'w' : g.black_id === user.id ? 'b' : null;
    if (!color) throw new GameError('Not your game', 403);
    const hist = await c.query<{ san: string }>('SELECT san FROM moves WHERE game_id=$1 ORDER BY ply', [id]);
    const chess = new Chess();
    for (const m of hist.rows) chess.move(m.san);
    if (typeof input.ply === 'number' && input.ply !== hist.rows.length) throw new GameError('Position changed, reload', 409);
    if (chess.turn() !== color) throw new GameError('Not your turn');
    let mv;
    try {
      mv = chess.move({ from: input.from, to: input.to, promotion: input.promotion || 'q' });
    } catch {
      throw new GameError('Illegal move');
    }
    const ply = hist.rows.length + 1;
    await c.query('INSERT INTO moves (game_id, ply, san, uci, user_id) VALUES ($1,$2,$3,$4,$5)',
      [id, ply, mv.san, mv.from + mv.to + (mv.promotion || ''), user.id]);
    const end = outcome(chess);
    // Making a move declines any pending draw offer from the opponent.
    await c.query(
      `UPDATE games SET fen=$2, updated_at=now(), draw_offer_by = CASE WHEN draw_offer_by=$3 THEN draw_offer_by ELSE NULL END,
       status=$4, result=$5, termination=$6 WHERE id=$1`,
      [id, chess.fen(), user.id, end ? 'finished' : 'active', end?.result ?? null, end?.termination ?? null]);
    return { g, san: mv.san, ply, end, oppId: color === 'w' ? g.black_id : g.white_id };
  });

  await publish(id, 'move', { ply: res.ply });
  const moveNo = Math.ceil(res.ply / 2);
  const notation = `${moveNo}${res.ply % 2 ? '.' : '...'} ${res.san}`;
  if (res.end) {
    void notify(res.oppId, `Game over: ${res.end.result}`,
      `${user.username} played ${notation}. The game ended by ${TERMINATION_TEXT[res.end.termination]} (${res.end.result}).\n\n${gameLink(id)}`);
  } else {
    void notify(res.oppId, `${user.username} played ${notation} - your move`,
      `${user.username} played ${notation}. It's your move.\n\n${gameLink(id)}`, id);
  }
  return res;
}

export type GameAction = 'resign' | 'offer_draw' | 'accept_draw' | 'decline_draw';

export async function gameAction(id: string, user: User, action: GameAction) {
  const res = await tx(async (c) => {
    const g = await lockGame(c, id);
    if (!g) throw new GameError('Game not found', 404);
    if (g.status !== 'active') throw new GameError('Game is over');
    const color = g.white_id === user.id ? 'w' : g.black_id === user.id ? 'b' : null;
    if (!color) throw new GameError('Not your game', 403);
    const oppId = color === 'w' ? g.black_id : g.white_id;
    switch (action) {
      case 'resign':
        await c.query(`UPDATE games SET status='finished', result=$2, termination='resignation', draw_offer_by=NULL, updated_at=now() WHERE id=$1`,
          [id, color === 'w' ? '0-1' : '1-0']);
        return { oppId, subject: `${user.username} resigned`, text: `${user.username} resigned. You win!` };
      case 'offer_draw':
        if (g.draw_offer_by === oppId) throw new GameError('Your opponent already offered a draw; accept it instead');
        await c.query('UPDATE games SET draw_offer_by=$2, updated_at=now() WHERE id=$1', [id, user.id]);
        return { oppId, subject: `${user.username} offers a draw`, text: `${user.username} offered a draw.` };
      case 'accept_draw':
        if (g.draw_offer_by !== oppId) throw new GameError('No draw offer to accept');
        await c.query(`UPDATE games SET status='finished', result='1/2-1/2', termination='agreement', draw_offer_by=NULL, updated_at=now() WHERE id=$1`, [id]);
        return { oppId, subject: 'Draw agreed', text: `${user.username} accepted your draw offer. Game drawn.` };
      case 'decline_draw':
        if (g.draw_offer_by !== oppId) throw new GameError('No draw offer to decline');
        await c.query('UPDATE games SET draw_offer_by=NULL, updated_at=now() WHERE id=$1', [id]);
        return null;
      default:
        throw new GameError('Unknown action');
    }
  });
  await publish(id, action);
  if (res) void notify(res.oppId, res.subject, `${res.text}\n\n${gameLink(id)}`, action === 'offer_draw' ? id : undefined);
}

export async function createGame(creator: User, opts: { opponentId: number; color: 'w' | 'b' | 'random'; pieceSet: string }) {
  const opp = await one<{ id: number; username: string }>('SELECT id, username FROM users WHERE id=$1', [opts.opponentId]);
  if (!opp || opp.id === creator.id) throw new GameError('Pick a valid opponent');
  const color = opts.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : opts.color;
  const id = newGameId();
  const [white, black] = color === 'w' ? [creator.id, opp.id] : [opp.id, creator.id];
  await query(`INSERT INTO games (id, white_id, black_id, created_by, piece_set, fen) VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, white, black, creator.id, opts.pieceSet, new Chess().fen()]);
  void notify(opp.id, `${creator.username} challenged you to a game`,
    `${creator.username} started a game with you. You play ${color === 'w' ? 'black' : 'white'}.${color === 'b' ? ' It\'s your move.' : ''}\n\n${gameLink(id)}`);
  return id;
}

export type GameListItem = {
  id: string; white: string; black: string; you: 'w' | 'b'; status: string; result: string | null;
  termination: string | null; yourTurn: boolean; plies: number; updatedAt: string; pieceSet: string; drawOffered: boolean;
};

export async function listGames(user: User): Promise<GameListItem[]> {
  const rows = await query(
    `SELECT g.id, g.status, g.result, g.termination, g.fen, g.updated_at, g.piece_set, g.white_id, g.draw_offer_by,
            w.username AS white, b.username AS black,
            (SELECT count(*)::int FROM moves m WHERE m.game_id=g.id) AS plies
     FROM games g JOIN users w ON w.id=g.white_id JOIN users b ON b.id=g.black_id
     WHERE g.white_id=$1 OR g.black_id=$1 ORDER BY g.updated_at DESC`, [user.id]);
  return rows.map((r: any) => {
    const you = r.white_id === user.id ? 'w' : 'b';
    const turn = r.fen.split(' ')[1];
    return {
      id: r.id, white: r.white, black: r.black, you, status: r.status, result: r.result, termination: r.termination,
      yourTurn: r.status === 'active' && turn === you, plies: r.plies, updatedAt: new Date(r.updated_at).toISOString(),
      pieceSet: r.piece_set, drawOffered: r.status === 'active' && r.draw_offer_by != null && r.draw_offer_by !== user.id,
    };
  });
}
