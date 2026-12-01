'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Chess, type Square } from 'chess.js';
import type { GameState } from '@/lib/games';
import { PIECE_SETS } from '@/lib/pieceSets';
import type { Color, PieceType } from './pieces3d';

const Board3D = dynamic(() => import('./Board3D'), { ssr: false, loading: () => <div className="muted" style={{ padding: 20 }}>Loading board…</div> });

const GLYPH: Record<string, string> = { wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛' };
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const TERM: Record<string, string> = {
  checkmate: 'Checkmate', resignation: 'Resignation', stalemate: 'Stalemate', threefold: 'Threefold repetition',
  'fifty-move': '50-move rule', insufficient: 'Insufficient material', agreement: 'Draw agreed',
};

export default function GameClient({ initial }: { initial: GameState }) {
  const [g, setG] = useState(initial);
  const [view, setView] = useState<number | null>(null); // null = live position
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [orientation, setOrientation] = useState<Color>(initial.you === 'b' ? 'b' : 'w');
  const [error, setError] = useState('');
  const [confirmResign, setConfirmResign] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const movesRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await fetch(`/api/games/${initial.id}`, { cache: 'no-store' });
    if (r.ok) setG(await r.json());
  }, [initial.id]);

  // realtime: SSE, with polling fallback
  useEffect(() => {
    const es = new EventSource(`/api/games/${initial.id}/events`);
    es.onmessage = (e) => { try { if (JSON.parse(e.data).type !== 'hello') refresh(); } catch {} };
    const poll = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 45000);
    const vis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => { es.close(); clearInterval(poll); document.removeEventListener('visibilitychange', vis); };
  }, [initial.id, refresh]);

  const live = useMemo(() => {
    const c = new Chess();
    for (const m of g.moves) c.move(m);
    return c;
  }, [g.moves]);
  const history = useMemo(() => live.history({ verbose: true }), [live]);

  const ply = view ?? g.moves.length;
  const shown = useMemo(() => {
    if (ply === g.moves.length) return live;
    const c = new Chess();
    for (let i = 0; i < ply; i++) c.move(g.moves[i]);
    return c;
  }, [ply, live, g.moves]);

  useEffect(() => { if (view === null && movesRef.current) movesRef.current.scrollTop = movesRef.current.scrollHeight; }, [g.moves.length, view]);

  const active = g.status === 'active';
  const myTurn = active && g.you != null && live.turn() === g.you;
  const canMove = myTurn && view === null && !busy;

  const lastMove = ply > 0 ? { from: history[ply - 1].from, to: history[ply - 1].to } : null;
  const checkSquare = useMemo(() => {
    if (!shown.inCheck()) return null;
    for (const row of shown.board()) for (const p of row) if (p && p.type === 'k' && p.color === shown.turn()) return p.square;
    return null;
  }, [shown]);

  const selectable = useCallback((sq: string) => {
    if (!canMove) return false;
    const pc = live.get(sq as Square);
    return !!pc && pc.color === g.you;
  }, [canMove, live, g.you]);
  const targets = useCallback((sq: string) => (canMove ? live.moves({ square: sq as Square, verbose: true }).map((m) => m.to) : []), [canMove, live]);

  async function submit(from: string, to: string, promotion?: string) {
    setError(''); setBusy(true);
    const before = g;
    // optimistic
    try {
      const c = new Chess(); for (const m of g.moves) c.move(m);
      const mv = c.move({ from, to, promotion });
      setG({ ...g, moves: [...g.moves, mv.san], drawOfferBy: g.drawOfferBy === g.you ? g.drawOfferBy : null });
    } catch { setBusy(false); return; }
    const r = await fetch(`/api/games/${g.id}/move`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, promotion, ply: before.moves.length }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setG(j); else { setError(j.error || 'Move failed'); setG(before); refresh(); }
    setBusy(false);
  }

  function onMove(from: string, to: string) {
    const opts = live.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to);
    if (!opts.length) return;
    if (opts.some((m) => m.promotion)) setPromo({ from, to });
    else submit(from, to);
  }

  async function act(action: string) {
    setError(''); setBusy(true);
    const r = await fetch(`/api/games/${g.id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) setG(j); else setError(j.error || 'Failed');
    setBusy(false); setConfirmResign(false);
  }

  const captured = useMemo(() => {
    const left: Record<string, number> = {};
    for (const row of shown.board()) for (const p of row) if (p) left[p.color + p.type] = (left[p.color + p.type] || 0) + 1;
    const out: Record<Color, string[]> = { w: [], b: [] }; // pieces captured BY that colour
    let mat = 0;
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const lostW = Math.max(0, START[t] - (left['w' + t] || 0)), lostB = Math.max(0, START[t] - (left['b' + t] || 0));
      for (let i = 0; i < lostB; i++) out.w.push(GLYPH['b' + t]);
      for (let i = 0; i < lostW; i++) out.b.push(GLYPH['w' + t]);
      mat += (lostB - lostW) * VALUE[t];
    }
    return { ...out, diff: mat };
  }, [shown]);

  const board = useMemo(() => shown.board().map((r) => r.map((c) => (c ? { type: c.type as PieceType, color: c.color as Color } : null))), [shown]);

  let status: string;
  if (!active) {
    const winner = g.result === '1-0' ? g.white.username : g.result === '0-1' ? g.black.username : null;
    status = `${TERM[g.termination || ''] || 'Game over'} · ${winner ? `${winner} wins` : 'Draw'} (${g.result})`;
  } else if (g.you == null) status = `${live.turn() === 'w' ? 'White' : 'Black'} to move`;
  else status = myTurn ? (live.inCheck() ? 'Check! Your move' : 'Your move') : `Waiting for ${g.you === 'w' ? g.black.username : g.white.username}`;

  const top: Color = orientation === 'w' ? 'b' : 'w';
  const PlayerBar = ({ color }: { color: Color }) => {
    const pl = color === 'w' ? g.white : g.black;
    const isYou = g.you === color;
    const diff = color === 'w' ? captured.diff : -captured.diff;
    return (
      <div className={`player ${active && live.turn() === color ? 'active' : ''}`}>
        <div>
          <div className="name">
            {g.you && !isYou && <span className={`dot ${g.opponentOnline ? 'on' : ''}`} title={g.opponentOnline ? 'Online' : 'Offline'} />}
            {pl.username}{isYou && <span className="muted" style={{ fontWeight: 400 }}>(you)</span>}
          </div>
          <div className="captured">{captured[color].join('')}{diff > 0 && <span style={{ letterSpacing: 0, fontSize: '.85rem' }}> +{diff}</span>}</div>
        </div>
        <span className="badge">{color === 'w' ? 'White' : 'Black'}</span>
      </div>
    );
  };

  const pgn = () => {
    const c = new Chess(); for (const m of g.moves) c.move(m);
    c.setHeader('Event', "Dave's Chess"); c.setHeader('White', g.white.username); c.setHeader('Black', g.black.username);
    c.setHeader('Date', g.createdAt.slice(0, 10).replace(/-/g, '.')); c.setHeader('Result', g.result || '*');
    return c.pgn();
  };

  const rows = [];
  for (let i = 0; i < g.moves.length; i += 2) rows.push(i);

  return (
    <div className="game">
      <div className="boardwrap">
        <Board3D board={board} orientation={orientation} pieceSet={g.pieceSet} lastMove={lastMove} checkSquare={checkSquare}
          selectable={selectable} targets={targets} onMove={canMove ? onMove : undefined} animateKey={ply} />
        {promo && (
          <div className="modal" onClick={() => setPromo(null)}>
            <div className="card" onClick={(e) => e.stopPropagation()}>
              {(['q', 'r', 'b', 'n'] as const).map((t) => (
                <button key={t} onClick={() => { const p = promo; setPromo(null); submit(p.from, p.to, t); }}>{GLYPH[(g.you || 'w') + t]}</button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="side">
        <PlayerBar color={top} />
        <div className={`status ${active ? '' : 'over'}`}>{status}</div>
        {active && g.drawOfferBy && g.you && g.drawOfferBy !== g.you && (
          <div className="banner">
            Draw offered by your opponent.
            <div className="row" style={{ marginTop: 8 }}>
              <button className="primary" disabled={busy} onClick={() => act('accept_draw')}>Accept</button>
              <button disabled={busy} onClick={() => act('decline_draw')}>Decline</button>
            </div>
          </div>
        )}
        {active && g.drawOfferBy && g.drawOfferBy === g.you && <div className="muted" style={{ textAlign: 'center' }}>Draw offer sent</div>}
        {error && <div className="error">{error}</div>}
        <div className="moves" ref={movesRef}>
          <table><tbody>
            {rows.map((i) => (
              <tr key={i}>
                <td>{i / 2 + 1}.</td>
                <td className={`mv ${ply === i + 1 ? 'cur' : ''}`} onClick={() => setView(i + 1 === g.moves.length ? null : i + 1)}>{g.moves[i]}</td>
                <td className={`mv ${ply === i + 2 ? 'cur' : ''}`} onClick={() => g.moves[i + 1] && setView(i + 2 === g.moves.length ? null : i + 2)}>{g.moves[i + 1] || ''}</td>
              </tr>
            ))}
            {g.moves.length === 0 && <tr><td colSpan={3} className="muted" style={{ textAlign: 'center', padding: 12 }}>No moves yet</td></tr>}
          </tbody></table>
        </div>
        <div className="navbtns">
          <button title="Start" onClick={() => setView(g.moves.length ? 0 : null)}>⏮</button>
          <button title="Back" onClick={() => setView(Math.max(0, ply - 1) === g.moves.length ? null : Math.max(0, ply - 1))}>◀</button>
          <button title="Forward" onClick={() => setView(ply + 1 >= g.moves.length ? null : ply + 1)}>▶</button>
          <button title="Live" onClick={() => setView(null)}>⏭</button>
        </div>
        <PlayerBar color={orientation} />
        <div className="actions">
          {active && g.you && (confirmResign
            ? <button className="danger" disabled={busy} onClick={() => act('resign')}>Confirm resign</button>
            : <button disabled={busy} onClick={() => setConfirmResign(true)}>Resign</button>)}
          {active && g.you && <button disabled={busy || g.drawOfferBy === g.you} onClick={() => act(g.drawOfferBy && g.drawOfferBy !== g.you ? 'accept_draw' : 'offer_draw')}>Offer draw</button>}
          <button onClick={() => setOrientation(orientation === 'w' ? 'b' : 'w')}>Flip board</button>
          <button onClick={async () => { await navigator.clipboard.writeText(pgn()); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied' : 'Copy PGN'}</button>
        </div>
        {confirmResign && <button className="linkish muted" onClick={() => setConfirmResign(false)}>Cancel resign</button>}
        <div className="muted" style={{ fontSize: '.8rem', textAlign: 'center' }}>
          {PIECE_SETS.find((s) => s.id === g.pieceSet)?.name} · drag to rotate, scroll to zoom
        </div>
      </div>
    </div>
  );
}
