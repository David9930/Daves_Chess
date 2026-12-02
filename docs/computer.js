// Play against the computer: Stockfish runs in a Web Worker in the browser (docs/engine/).
// Games are kept in this browser only (localStorage), nothing goes to the Sheet.
import { Chess } from 'chess.js';
import { createBoard, PIECE_SETS, mountBoardLook, boardPrefs } from './board.js';

const KEY = 'dc_cpu_game';
const GLYPH = { wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 }, START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
// Rough strength guide. Skill Level is Stockfish's own handicap (0-20); depth and think time cap it further.
export const LEVELS = [
  { skill: 0, depth: 1, ms: 50, label: 'Beginner' },
  { skill: 2, depth: 2, ms: 100, label: 'Novice' },
  { skill: 4, depth: 3, ms: 150, label: 'Casual' },
  { skill: 7, depth: 5, ms: 250, label: 'Club' },
  { skill: 10, depth: 8, ms: 400, label: 'Strong club' },
  { skill: 13, depth: 12, ms: 600, label: 'Expert' },
  { skill: 17, depth: 16, ms: 1000, label: 'Master' },
  { skill: 20, depth: 22, ms: 1500, label: 'Full strength' },
];

const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const save = (g) => { try { g ? localStorage.setItem(KEY, JSON.stringify(g)) : localStorage.removeItem(KEY); } catch {} };
export const currentComputerGame = () => { const g = load(); return g && !g.result ? g : null; };

// ---------- engine ----------
class Engine {
  constructor() {
    this.w = new Worker(new URL('./engine/stockfish-18-lite-single.js', import.meta.url));
    this.wait = null;
    this.w.onmessage = (e) => { const line = String(e.data); if (this.wait && this.wait.test(line)) { const r = this.wait.resolve; this.wait = null; r(line); } };
    this.ready = this.cmd('uci', /^uciok/).then(() => this.cmd('isready', /^readyok/));
  }
  cmd(text, until) {
    return new Promise((resolve) => { if (until) this.wait = { test: (l) => until.test(l), resolve }; this.w.postMessage(text); if (!until) resolve(); });
  }
  async bestMove(fen, level) {
    await this.ready;
    const L = LEVELS[level - 1];
    await this.cmd(`setoption name Skill Level value ${L.skill}`);
    await this.cmd('ucinewgame'); await this.cmd('isready', /^readyok/);
    await this.cmd(`position fen ${fen}`);
    const line = await this.cmd(`go depth ${L.depth} movetime ${L.ms}`, /^bestmove/);
    const m = line.split(' ')[1];
    return m && m !== '(none)' ? { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] } : null;
  }
  stop() { this.w.terminate(); }
}

// ---------- setup page ----------
export function viewComputerSetup({ $app, esc, onCleanup }) {
  const cur = currentComputerGame();
  let level = Number(localStorage.getItem('dc_cpu_level')) || 3, color = 'w', set = 'staunton';
  $app.innerHTML = `<h1>Play the computer</h1>
    ${cur ? `<div class="banner" style="margin-bottom:16px">You have a game in progress (level ${cur.level}, move ${Math.floor(cur.moves.length / 2) + 1}). <a href="#/computer/play" class="btn primary" style="margin-left:8px">Continue it</a></div>` : ''}
    <div class="newgame"><div class="card">
    <label>Difficulty</label><div class="seg" id="lvl" style="flex-wrap:wrap">${LEVELS.map((_, i) => `<button type="button" data-v="${i + 1}">${i + 1}</button>`).join('')}</div>
    <div class="muted" id="lvlname" style="font-size:.85rem;margin-top:4px"></div>
    <label>You play</label><div class="seg" id="col">${[['w', 'White'], ['random', 'Random'], ['b', 'Black']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>
    <label>Piece set (3D view)</label><div class="sets" id="sets">${PIECE_SETS.map(([id, n, d]) => `<button type="button" class="setopt" data-v="${id}">${n}<small>${d}</small></button>`).join('')}</div>
    <p class="muted" style="font-size:.85rem">The computer is Stockfish, running in your browser. This game is saved on this device only${cur ? ' and replaces the one in progress' : ''}.</p>
    <button class="primary full" id="go">Start game</button><div class="setup-look" id="look"></div></div>
    <div class="preview boardwrap" id="pv"></div></div>`;
  const board = createBoard(document.getElementById('pv')), start = new Chess().board(), unlook = mountBoardLook(document.getElementById('look'));
  const paint = () => {
    document.querySelectorAll('#lvl button').forEach((b) => b.classList.toggle('sel', Number(b.dataset.v) === level));
    document.querySelectorAll('#col button').forEach((b) => b.classList.toggle('sel', b.dataset.v === color));
    document.querySelectorAll('#sets button').forEach((b) => b.classList.toggle('sel', b.dataset.v === set));
    document.getElementById('lvlname').textContent = `Level ${level}: ${LEVELS[level - 1].label}`;
    board.update({ board: start, pieceSet: set, orientation: color === 'b' ? 'b' : 'w' });
  };
  const pickFrom = (id, fn) => { document.getElementById(id).onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { fn(v); paint(); } }; };
  pickFrom('lvl', (v) => { level = Number(v); });
  pickFrom('col', (v) => { color = v; });
  pickFrom('sets', (v) => { set = v; });
  document.getElementById('go').onclick = () => {
    try { localStorage.setItem('dc_cpu_level', String(level)); } catch {}
    save({ moves: [], level, you: color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color, pieceSet: set, result: null, termination: null, startedAt: new Date().toISOString() });
    location.hash = '#/computer/play';
  };
  paint();
  onCleanup(() => { board.destroy(); unlook(); });
}

// ---------- play page ----------
export function viewComputerGame({ $app, esc, onCleanup, username }) {
  let g = load();
  if (!g) { location.hash = '#/computer'; return; }
  $app.innerHTML = `<div class="game"><div class="boardwrap" id="bw"></div><div class="side">
    <div class="player" id="pTop"></div><div class="status" id="status"></div>
    <div class="moves" id="moves"></div>
    <div class="player" id="pBot"></div><div class="actions" id="actions"></div>
    <div id="look"></div><div class="muted" style="font-size:.8rem;text-align:center" id="foot"></div></div></div>`;
  const $ = (x) => document.getElementById(x), bw = $('bw'), board = createBoard(bw), unlook = mountBoardLook($('look'));
  let engine = null, thinking = false, orient = g.you, confirmResign = false, alive = true;
  try { engine = new Engine(); } catch (e) { console.error(e); }

  const chess = () => { const c = new Chess(); for (const m of g.moves) c.move(m); return c; };
  function finish(c) {
    if (c.isCheckmate()) { g.result = c.turn() === 'w' ? '0-1' : '1-0'; g.termination = 'Checkmate'; }
    else if (c.isStalemate()) { g.result = '1/2-1/2'; g.termination = 'Stalemate'; }
    else if (c.isInsufficientMaterial()) { g.result = '1/2-1/2'; g.termination = 'Insufficient material'; }
    else if (c.isThreefoldRepetition()) { g.result = '1/2-1/2'; g.termination = 'Threefold repetition'; }
    else if (c.isDraw()) { g.result = '1/2-1/2'; g.termination = '50-move rule'; }
  }
  function play(mv) {
    const c = chess();
    try { const r = c.move(mv); g.moves.push(r.san); } catch { return false; }
    finish(c); save(g); render(true); return true;
  }
  async function computerTurn() {
    const c = chess();
    if (g.result || c.turn() === g.you || thinking || !engine) return;
    thinking = true; render(false);
    const started = Date.now();
    let mv = null;
    try { mv = await engine.bestMove(c.fen(), g.level); } catch (e) { console.error(e); }
    await new Promise((r) => setTimeout(r, Math.max(0, 450 - (Date.now() - started)))); // don't reply instantly
    thinking = false;
    if (!alive) return;
    if (!mv || !play(mv)) { $('status').textContent = 'The engine could not move. Try New game.'; }
  }

  function render(animate) {
    const c = chess(), hist = c.history({ verbose: true }), last = hist[hist.length - 1];
    const active = !g.result, myTurn = active && c.turn() === g.you && !thinking;
    let check = null; if (c.inCheck()) for (const r of c.board()) for (const p of r) if (p && p.type === 'k' && p.color === c.turn()) check = p.square;
    board.update({
      board: c.board(), orientation: orient, pieceSet: g.pieceSet, check, animate: !!animate,
      lastMove: last ? { from: last.from, to: last.to } : null,
      selectable: (sq) => myTurn && c.get(sq)?.color === g.you,
      targets: (sq) => (myTurn ? c.moves({ square: sq, verbose: true }).map((m) => m.to) : []),
      onMove: myTurn ? (from, to) => {
        const opts = c.moves({ square: from, verbose: true }).filter((m) => m.to === to);
        if (!opts.length) return;
        if (opts.some((m) => m.promotion)) promo(from, to); else if (play({ from, to })) computerTurn();
      } : null,
    });
    const youName = esc(username || 'You'), cpuName = `Computer (level ${g.level})`;
    let st;
    if (!active) {
      const youWon = (g.result === '1-0' && g.you === 'w') || (g.result === '0-1' && g.you === 'b');
      st = `${esc(g.termination)} · ${g.result === '1/2-1/2' ? 'Draw' : youWon ? 'You win' : 'Computer wins'} (${g.result})`;
    } else st = thinking ? 'Computer is thinking…' : c.inCheck() ? 'Check! Your move' : 'Your move';
    $('status').innerHTML = st; $('status').className = 'status' + (active ? '' : ' over');
    const left = {}; for (const r of c.board()) for (const p of r) if (p) left[p.color + p.type] = (left[p.color + p.type] || 0) + 1;
    const cap = { w: '', b: '' }; let diff = 0;
    for (const t of ['q', 'r', 'b', 'n', 'p']) { const lw = Math.max(0, START[t] - (left['w' + t] || 0)), lb = Math.max(0, START[t] - (left['b' + t] || 0)); cap.w += GLYPH['b' + t].repeat(lb); cap.b += GLYPH['w' + t].repeat(lw); diff += (lb - lw) * VAL[t]; }
    const bar = (col) => {
      const d = col === 'w' ? diff : -diff;
      return `<div><div class="name">${col === g.you ? youName + ' <span class="muted" style="font-weight:400">(you)</span>' : cpuName}</div><div class="captured">${cap[col]}${d > 0 ? `<span style="letter-spacing:0;font-size:.85rem"> +${d}</span>` : ''}</div></div><span class="badge">${col === 'w' ? 'White' : 'Black'}</span>`;
    };
    const top = orient === 'w' ? 'b' : 'w';
    $('pTop').innerHTML = bar(top); $('pTop').className = 'player' + (active && c.turn() === top ? ' active' : '');
    $('pBot').innerHTML = bar(orient); $('pBot').className = 'player' + (active && c.turn() === orient ? ' active' : '');
    let rows = ''; for (let i = 0; i < g.moves.length; i += 2) rows += `<tr><td>${i / 2 + 1}.</td><td class="${i === g.moves.length - 1 ? 'cur' : ''}">${esc(g.moves[i])}</td><td class="${i + 1 === g.moves.length - 1 ? 'cur' : ''}">${esc(g.moves[i + 1] || '')}</td></tr>`;
    $('moves').innerHTML = `<table><tbody>${rows || '<tr><td colspan="3" class="muted" style="text-align:center;padding:12px">No moves yet</td></tr>'}</tbody></table>`;
    $('moves').scrollTop = 1e6;
    const canUndo = !thinking && g.moves.some((_, i) => (i % 2 === 0 ? 'w' : 'b') === g.you);
    $('actions').innerHTML = (active ? (confirmResign ? '<button class="danger" data-a="resign">Confirm resign</button>' : '<button data-a="ask-resign">Resign</button>') : '') +
      `<button data-a="undo" ${canUndo ? '' : 'disabled'}>Take back</button><button data-a="flip">Flip board</button><a class="btn" href="#/computer">New game</a>` +
      (confirmResign ? '<button data-a="cancel" class="linkish muted">Cancel resign</button>' : '');
    $('foot').textContent = `${boardPrefs().view === '3d' ? (PIECE_SETS.find((p) => p[0] === g.pieceSet) || [])[1] + ' · ' : ''}level ${g.level} (${LEVELS[g.level - 1].label}) · saved on this device${engine ? '' : ' · engine failed to load'}`;
  }
  function promo(from, to) {
    const d = document.createElement('div'); d.className = 'promo';
    d.innerHTML = `<div class="card">${['q', 'r', 'b', 'n'].map((t) => `<button data-t="${t}">${GLYPH[g.you + t]}</button>`).join('')}</div>`;
    d.onclick = (e) => { const t = e.target.dataset?.t; d.remove(); if (t && play({ from, to, promotion: t })) computerTurn(); };
    bw.appendChild(d);
  }
  $app.querySelector('.side').addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'ask-resign') confirmResign = true;
    else if (a === 'cancel') confirmResign = false;
    else if (a === 'resign') { g.result = g.you === 'w' ? '0-1' : '1-0'; g.termination = 'Resignation'; confirmResign = false; save(g); }
    else if (a === 'flip') orient = orient === 'w' ? 'b' : 'w';
    else if (a === 'undo') {
      // take back to just before your last move
      let i = g.moves.length - 1; while (i >= 0 && (i % 2 === 0 ? 'w' : 'b') !== g.you) i--;
      if (i >= 0) { g.moves = g.moves.slice(0, i); g.result = null; g.termination = null; save(g); }
    }
    render(false);
  });
  render(false);
  computerTurn(); // computer opens when you play black, or resumes after a reload
  onCleanup(() => { alive = false; engine?.stop(); board.destroy(); unlook(); });
}
