'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Chess } from 'chess.js';
import { PIECE_SETS } from '@/lib/pieceSets';
import type { Color, PieceType } from './pieces3d';

const Board3D = dynamic(() => import('./Board3D'), { ssr: false });

export default function NewGameClient({ opponents, isAdmin }: { opponents: { id: number; username: string }[]; isAdmin: boolean }) {
  const [opp, setOpp] = useState(opponents[0]?.id ?? 0);
  const [color, setColor] = useState<'w' | 'b' | 'random'>('random');
  const [set, setSet] = useState<string>('staunton');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const board = useMemo(() => new Chess().board().map((r) => r.map((c) => (c ? { type: c.type as PieceType, color: c.color as Color } : null))), []);

  if (!opponents.length) {
    return <div className="card narrow"><h1>New game</h1><p className="muted">No opponents yet. {isAdmin ? <>Create an invite on the <Link href="/invites">Invites</Link> page.</> : 'Ask the host to invite someone.'}</p></div>;
  }

  return (
    <>
      <h1>New game</h1>
      <div className="newgame">
        <div className="card">
          <label>Opponent</label>
          <select value={opp} onChange={(e) => setOpp(Number(e.target.value))}>
            {opponents.map((o) => <option key={o.id} value={o.id}>{o.username}</option>)}
          </select>
          <label>You play</label>
          <div className="seg">
            {([['w', 'White'], ['random', 'Random'], ['b', 'Black']] as const).map(([v, l]) => (
              <button key={v} type="button" className={color === v ? 'sel' : ''} onClick={() => setColor(v)}>{l}</button>
            ))}
          </div>
          <label>Piece set</label>
          <div className="sets">
            {PIECE_SETS.map((s) => (
              <button key={s.id} type="button" className={`setopt ${set === s.id ? 'sel' : ''}`} onClick={() => setSet(s.id)}>
                {s.name}<small>{s.desc}</small>
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: '.85rem' }}>Play live when you&apos;re both online, or move whenever you like. Your opponent gets an email when you move and they aren&apos;t watching.</p>
          {error && <div className="error">{error}</div>}
          <button className="primary full" disabled={busy} onClick={async () => {
            setBusy(true); setError('');
            const r = await fetch('/api/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ opponentId: opp, color, pieceSet: set }) });
            const j = await r.json();
            if (r.ok) location.href = `/games/${j.id}`; else { setError(j.error); setBusy(false); }
          }}>Start game</button>
        </div>
        <div className="preview">
          <Board3D board={board} orientation={color === 'b' ? 'b' : 'w'} pieceSet={set} />
        </div>
      </div>
    </>
  );
}
