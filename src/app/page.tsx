import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { listGames, TERMINATION_TEXT, type GameListItem } from '@/lib/games';
import { PIECE_SETS } from '@/lib/pieceSets';
import LiveRefresh from '@/components/LiveRefresh';

export const dynamic = 'force-dynamic';

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function Item({ g }: { g: GameListItem }) {
  const opp = g.you === 'w' ? g.black : g.white;
  const set = PIECE_SETS.find((p) => p.id === g.pieceSet)?.name;
  let badge = g.yourTurn ? <span className="badge turn">Your move</span> : <span className="badge">Waiting</span>;
  if (g.status !== 'active') {
    const won = (g.result === '1-0' && g.you === 'w') || (g.result === '0-1' && g.you === 'b');
    const txt = g.result === '1/2-1/2' ? 'Draw' : won ? 'Won' : 'Lost';
    badge = <span className="badge">{txt} · {TERMINATION_TEXT[g.termination || ''] || g.termination}</span>;
  }
  return (
    <Link href={`/games/${g.id}`} className="gameitem">
      <div>
        <div><strong>vs {opp}</strong> <span className="muted">as {g.you === 'w' ? 'White' : 'Black'}</span></div>
        <div className="muted" style={{ fontSize: '.85rem' }}>{set} · move {Math.floor(g.plies / 2) + 1} · {ago(g.updatedAt)}</div>
      </div>
      <div className="row">{g.drawOffered && <span className="badge">Draw offered</span>}{badge}</div>
    </Link>
  );
}

export default async function Home() {
  const user = await requireUser();
  const games = await listGames(user);
  const yourTurn = games.filter((g) => g.yourTurn);
  const waiting = games.filter((g) => g.status === 'active' && !g.yourTurn);
  const done = games.filter((g) => g.status !== 'active');
  return (
    <>
      <LiveRefresh intervalMs={30000} />
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Your games</h1>
        <Link href="/games/new" className="btn primary">New game</Link>
      </div>
      {games.length === 0 && <p className="muted">No games yet. {user.is_admin ? <>Invite someone on the <Link href="/invites">Invites</Link> page, then start a game.</> : 'Start one with New game.'}</p>}
      {yourTurn.length > 0 && <><h2>Your move</h2><div className="list">{yourTurn.map((g) => <Item key={g.id} g={g} />)}</div></>}
      {waiting.length > 0 && <><h2>Waiting for opponent</h2><div className="list">{waiting.map((g) => <Item key={g.id} g={g} />)}</div></>}
      {done.length > 0 && <><h2>Finished</h2><div className="list">{done.map((g) => <Item key={g.id} g={g} />)}</div></>}
    </>
  );
}
