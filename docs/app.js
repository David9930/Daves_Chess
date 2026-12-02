import { Chess } from 'chess.js';
import { CONFIG } from './config.js';
import { createBoard, PIECE_SETS, mountBoardLook, boardPrefs } from './board.js';
import { viewComputerSetup, viewComputerGame, currentComputerGame, LEVELS } from './computer.js';

const $app = document.getElementById('app'), $nav = document.getElementById('nav');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GLYPH = { wp: '♙', wn: '♘', wb: '♗', wr: '♖', wq: '♕', bp: '♟', bn: '♞', bb: '♝', br: '♜', bq: '♛' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 }, START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const TERM = { checkmate: 'Checkmate', resignation: 'Resignation', stalemate: 'Stalemate', threefold: 'Threefold repetition', 'fifty-move': '50-move rule', insufficient: 'Insufficient material', agreement: 'Draw agreed' };

// ---------- session + api ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};
let me = null;

async function api(action, data = {}) {
  const r = await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify({ action, token: store.get('dc_token'), ...data }) });
  const j = await r.json().catch(() => ({ error: 'Server unreachable' }));
  if (j.error) {
    if (j.code === 401) { store.set('dc_token', null); me = null; if (!location.hash.startsWith('#/invite')) location.hash = '#/login'; }
    throw new Error(j.error);
  }
  return j;
}

// ---------- routing ----------
let cleanup = null, gen = 0;
async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  gen++;
  const [, page = '', arg] = (location.hash || '#/').split('/');
  if (page === 'invite') return viewInvite(arg);
  if (page === 'setup') return viewSetup();
  if (!store.get('dc_token')) {
    try { if ((await api('status')).needsSetup) return (location.hash = '#/setup'); } catch (e) { return fatal(e); }
    return viewLogin();
  }
  if (!me) { try { me = (await api('me')).user; } catch { return; } }
  nav();
  if (page === 'game' && arg) return viewGame(arg);
  if (page === 'computer') {
    const ctx = { $app, esc, username: me.username, onCleanup: (fn) => { cleanup = fn; } };
    return arg === 'play' ? viewComputerGame(ctx) : viewComputerSetup(ctx);
  }
  if (page === 'new') return viewNew();
  if (page === 'invites' && me.isAdmin) return viewInvites();
  if (page === 'settings') return viewSettings();
  if (page === 'login') return (location.hash = '#/');
  return viewHome();
}
window.addEventListener('hashchange', route);

function nav() {
  $nav.innerHTML = me ? `<a href="#/">Games</a><a href="#/new">New game</a><a href="#/computer">Play computer</a>${me.isAdmin ? '<a href="#/invites">Invites</a>' : ''}<a href="#/settings">${esc(me.username)}</a><button class="linkish" id="logout">Sign out</button>` : '';
  const lo = document.getElementById('logout');
  if (lo) lo.onclick = async () => { await api('logout').catch(() => {}); store.set('dc_token', null); me = null; nav(); location.hash = '#/login'; };
}
function fatal(e) {
  const unconfigured = CONFIG.API_URL.includes('PASTE_DEPLOYMENT_ID');
  $app.innerHTML = `<div class="card narrow"><h1>Can't reach the server</h1><p class="muted">${unconfigured ? 'Set API_URL in static/config.js to your Apps Script web app URL.' : esc(e.message)}</p></div>`;
}

// ---------- forms ----------
function authForm({ title, intro = '', fields, submit, action, extra = {}, after = '#/' }) {
  $nav.innerHTML = '';
  $app.innerHTML = `<div class="card narrow"><h1>${title}</h1>${intro}<form id="f">${fields.map((f) => `<label for="${f.name}">${f.label}</label><input id="${f.name}" name="${f.name}" type="${f.type || 'text'}" ${f.ac ? `autocomplete="${f.ac}"` : ''} ${f.optional ? '' : 'required'}>`).join('')}<div class="error" id="err"></div><button class="primary full" id="go">${submit}</button></form></div>`;
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const go = document.getElementById('go'); go.disabled = true; go.textContent = '…';
    try {
      const r = await api(action, { ...Object.fromEntries(new FormData(e.target)), ...extra });
      store.set('dc_token', r.token); me = null;
      if (location.hash === after) route(); else location.hash = after;
    } catch (x) { document.getElementById('err').textContent = x.message; go.disabled = false; go.textContent = submit; }
  };
}
const viewLogin = () => authForm({ title: 'Sign in', action: 'login', submit: 'Sign in', intro: '', fields: [{ name: 'username', label: 'Username', ac: 'username' }, { name: 'password', label: 'Password', type: 'password', ac: 'current-password' }] });
const viewSetup = () => authForm({ title: 'First-run setup', action: 'setup', submit: 'Create admin', after: '#/invites', intro: '<p class="muted">Create the admin account. Only the admin can send invites.</p>', fields: [{ name: 'setupToken', label: 'Setup token (SETUP_TOKEN script property)', type: 'password' }, { name: 'username', label: 'Admin username', ac: 'username' }, { name: 'email', label: 'Email (for notifications)', type: 'email', optional: true }, { name: 'password', label: 'Password (8+ chars)', type: 'password', ac: 'new-password' }] });
async function viewInvite(tok) {
  $app.innerHTML = '<div class="loading">Checking invite…</div>';
  let info; try { info = await api('inviteInfo', { invite: tok }); } catch (e) { return fatal(e); }
  if (!info.valid) { $nav.innerHTML = ''; $app.innerHTML = '<div class="card narrow"><h1>Invite unavailable</h1><p class="muted">This link is invalid, already used or expired. Ask for a new one.</p></div>'; return; }
  authForm({ title: "Join Dave's Chess", action: 'register', submit: 'Create account', extra: { invite: tok }, intro: `<p class="muted">${esc(info.inviter)} invited you to play. Pick a username and password.</p>`,
    fields: [{ name: 'username', label: 'Username', ac: 'username' }, { name: 'email', label: 'Email (move notifications)', type: 'email', ac: 'email' }, { name: 'password', label: 'Password (8+ chars)', type: 'password', ac: 'new-password' }] });
  if (info.email) document.getElementById('email').value = info.email;
}

// ---------- dashboard ----------
function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}
async function viewHome() {
  $app.innerHTML = '<div class="loading">Loading games…</div>';
  const load = async () => {
    let games; try { games = (await api('listGames')).games; } catch (e) { return fatal(e); }
    const item = (g) => {
      const opp = g.you === 'w' ? g.black.username : g.white.username, set = (PIECE_SETS.find((p) => p[0] === g.pieceSet) || [])[1];
      let badge = g.yourTurn ? '<span class="badge turn">Your move</span>' : '<span class="badge">Waiting</span>';
      if (g.status !== 'active') {
        const won = (g.result === '1-0' && g.you === 'w') || (g.result === '0-1' && g.you === 'b');
        badge = `<span class="badge">${g.result === '1/2-1/2' ? 'Draw' : won ? 'Won' : 'Lost'} · ${esc(TERM[g.termination] || g.termination)}</span>`;
      }
      return `<a href="#/game/${esc(g.id)}" class="gameitem"><div><div><strong>vs ${esc(opp)}</strong> <span class="muted">as ${g.you === 'w' ? 'White' : 'Black'}</span></div><div class="muted" style="font-size:.85rem">${esc(set)} · move ${Math.floor(g.moves.length / 2) + 1} · ${ago(g.updatedAt)}</div></div><div class="row">${g.drawOffered ? '<span class="badge">Draw offered</span>' : ''}${badge}</div></a>`;
    };
    const sec = (t, list) => (list.length ? `<h2>${t}</h2><div class="list">${list.map(item).join('')}</div>` : '');
    $app.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Your games</h1><a href="#/new" class="btn primary">New game</a></div>` +
      (games.length ? '' : `<p class="muted">No games yet. ${me.isAdmin ? 'Invite someone on the <a href="#/invites">Invites</a> page, then start a game.' : 'Start one with New game.'}</p>`) +
      (() => { const c = currentComputerGame(); return c ? `<h2>Against the computer</h2><div class="list"><a href="#/computer/play" class="gameitem"><div><div><strong>vs Computer</strong> <span class="muted">level ${c.level} (${LEVELS[c.level - 1].label}), as ${c.you === 'w' ? 'White' : 'Black'}</span></div><div class="muted" style="font-size:.85rem">move ${Math.floor(c.moves.length / 2) + 1} · saved on this device</div></div><span class="badge turn">Continue</span></a></div>` : ''; })() +
      sec('Your move', games.filter((g) => g.yourTurn)) + sec('Waiting for opponent', games.filter((g) => g.status === 'active' && !g.yourTurn)) + sec('Finished', games.filter((g) => g.status !== 'active'));
  };
  const my = gen;
  await load();
  if (my !== gen) return; // user navigated away while loading
  const vis = () => document.visibilityState === 'visible' && load();
  document.addEventListener('visibilitychange', vis);
  cleanup = () => document.removeEventListener('visibilitychange', vis);
}

// ---------- new game ----------
async function viewNew() {
  $app.innerHTML = '<div class="loading">Loading…</div>';
  const my = gen;
  let users; try { users = (await api('opponents')).users; } catch (e) { return fatal(e); }
  if (my !== gen) return;
  if (!users.length) { $app.innerHTML = `<div class="card narrow"><h1>New game</h1><p class="muted">No opponents yet. ${me.isAdmin ? 'Create an invite on the <a href="#/invites">Invites</a> page.' : 'Ask the host to invite someone.'}</p></div>`; return; }
  let color = 'random', set = 'staunton';
  $app.innerHTML = `<h1>New game</h1><div class="newgame"><div class="card">
    <label for="opp">Opponent</label><select id="opp">${users.map((u) => `<option value="${u.id}">${esc(u.username)}</option>`).join('')}</select>
    <label>You play</label><div class="seg" id="col">${[['w', 'White'], ['random', 'Random'], ['b', 'Black']].map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join('')}</div>
    <label>Piece set (3D view)</label><div class="sets" id="sets">${PIECE_SETS.map(([id, n, d]) => `<button type="button" class="setopt" data-v="${id}">${n}<small>${d}</small></button>`).join('')}</div>
    <p class="muted" style="font-size:.85rem">Play live when you're both online, or move whenever you like. Your opponent gets an email when you move and they aren't active.</p>
    <div class="error" id="err"></div><button class="primary full" id="go">Start game</button><div class="setup-look" id="look"></div></div>
    <div class="preview boardwrap" id="pv"></div></div>`;
  const board = createBoard(document.getElementById('pv')), start = new Chess().board(), unlook = mountBoardLook(document.getElementById('look'));
  const paint = () => {
    document.querySelectorAll('#col button').forEach((b) => b.classList.toggle('sel', b.dataset.v === color));
    document.querySelectorAll('#sets button').forEach((b) => b.classList.toggle('sel', b.dataset.v === set));
    board.update({ board: start, pieceSet: set, orientation: color === 'b' ? 'b' : 'w' });
  };
  document.getElementById('col').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { color = v; paint(); } };
  document.getElementById('sets').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v) { set = v; paint(); } };
  document.getElementById('go').onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = 'Starting…';
    try { const r = await api('createGame', { opponentId: Number(document.getElementById('opp').value), color, pieceSet: set }); location.hash = '#/game/' + r.id; }
    catch (x) { document.getElementById('err').textContent = x.message; e.target.disabled = false; e.target.textContent = 'Start game'; }
  };
  paint();
  cleanup = () => { board.destroy(); unlook(); };
}

// ---------- game ----------
async function viewGame(id) {
  $app.innerHTML = '<div class="loading">Loading game…</div>';
  const my = gen;
  let g; try { g = (await api('game', { id })).game; } catch (e) { $app.innerHTML = `<div class="card narrow"><h1>Game unavailable</h1><p class="muted">${esc(e.message)}</p></div>`; return; }
  if (my !== gen) return;
  $app.innerHTML = `<div class="game"><div class="boardwrap" id="bw"></div><div class="side">
    <div class="player" id="pTop"></div><div class="status" id="status"></div><div id="banner"></div><div class="error" id="err"></div>
    <div class="moves" id="moves"></div>
    <div class="navbtns"><button data-n="start" title="Start">⏮</button><button data-n="back" title="Back">◀</button><button data-n="fwd" title="Forward">▶</button><button data-n="live" title="Live">⏭</button></div>
    <div class="player" id="pBot"></div><div class="actions" id="actions"></div><div class="saving" id="saving"></div>
    <div id="look"></div><div class="muted" style="font-size:.8rem;text-align:center" id="foot"></div></div></div>`;
  const $ = (x) => document.getElementById(x), bw = $('bw'), board = createBoard(bw), unlook = mountBoardLook($('look'));
  let view = null, orient = g.you === 'b' ? 'b' : 'w', busy = false, confirmResign = false, lastPly = -1;

  const liveChess = () => { const c = new Chess(); for (const m of g.moves) c.move(m); return c; };
  async function refresh() {
    try { const n = (await api('game', { id })).game; if (!busy) { g = n; render(); } } catch {}
  }
  async function submit(from, to, promotion) {
    $('err').textContent = ''; busy = true; const before = g;
    try { const c = liveChess(); const mv = c.move({ from, to, promotion }); g = { ...g, moves: [...g.moves, mv.san], fen: c.fen(), drawOfferBy: g.drawOfferBy === g.you ? g.drawOfferBy : null }; } catch { busy = false; return; }
    view = null; render(); $('saving').textContent = 'Saving move…';
    try { g = (await api('move', { id, from, to, promotion, ply: before.moves.length })).game; }
    catch (x) { $('err').textContent = x.message; g = before; refresh(); }
    busy = false; $('saving').textContent = ''; render();
  }
  async function act(type) {
    $('err').textContent = ''; busy = true; $('saving').textContent = 'Saving…';
    try { g = (await api('gameAction', { id, type })).game; } catch (x) { $('err').textContent = x.message; }
    busy = false; confirmResign = false; $('saving').textContent = ''; render();
  }
  function promo(from, to) {
    const d = document.createElement('div'); d.className = 'promo';
    d.innerHTML = `<div class="card">${['q', 'r', 'b', 'n'].map((t) => `<button data-t="${t}">${GLYPH[(g.you || 'w') + t]}</button>`).join('')}</div>`;
    d.onclick = (e) => { const t = e.target.dataset?.t; d.remove(); if (t) submit(from, to, t); };
    bw.appendChild(d);
  }

  function render() {
    const live = liveChess(), hist = live.history({ verbose: true }), ply = view ?? g.moves.length;
    const shown = ply === g.moves.length ? live : (() => { const c = new Chess(); for (let i = 0; i < ply; i++) c.move(g.moves[i]); return c; })();
    const active = g.status === 'active', myTurn = active && g.you && live.turn() === g.you, canMove = myTurn && view === null && !busy;
    let check = null; if (shown.inCheck()) for (const r of shown.board()) for (const p of r) if (p && p.type === 'k' && p.color === shown.turn()) check = p.square;
    board.update({
      board: shown.board(), orientation: orient, pieceSet: g.pieceSet, check, animate: ply !== lastPly,
      lastMove: ply ? { from: hist[ply - 1].from, to: hist[ply - 1].to } : null,
      selectable: (sq) => canMove && live.get(sq)?.color === g.you,
      targets: (sq) => (canMove ? live.moves({ square: sq, verbose: true }).map((m) => m.to) : []),
      onMove: canMove ? (from, to) => { const opts = live.moves({ square: from, verbose: true }).filter((m) => m.to === to); if (opts.some((m) => m.promotion)) promo(from, to); else if (opts.length) submit(from, to); } : null,
    });
    lastPly = ply;
    // status
    let st;
    if (!active) { const w = g.result === '1-0' ? g.white.username : g.result === '0-1' ? g.black.username : null; st = `${TERM[g.termination] || 'Game over'} · ${w ? esc(w) + ' wins' : 'Draw'} (${g.result})`; }
    else if (!g.you) st = `${live.turn() === 'w' ? 'White' : 'Black'} to move`;
    else st = myTurn ? (live.inCheck() ? 'Check! Your move' : 'Your move') : `Waiting for ${esc(g.you === 'w' ? g.black.username : g.white.username)}`;
    $('status').innerHTML = st; $('status').className = 'status' + (active ? '' : ' over');
    // players + captured
    const left = {}; for (const r of shown.board()) for (const p of r) if (p) left[p.color + p.type] = (left[p.color + p.type] || 0) + 1;
    const cap = { w: '', b: '' }; let diff = 0;
    for (const t of ['q', 'r', 'b', 'n', 'p']) { const lw = Math.max(0, START[t] - (left['w' + t] || 0)), lb = Math.max(0, START[t] - (left['b' + t] || 0)); cap.w += GLYPH['b' + t].repeat(lb); cap.b += GLYPH['w' + t].repeat(lw); diff += (lb - lw) * VAL[t]; }
    const bar = (c) => {
      const p = c === 'w' ? g.white : g.black, you = g.you === c, d = c === 'w' ? diff : -diff;
      return `<div><div class="name">${g.you && !you ? `<span class="dot ${g.opponentOnline ? 'on' : ''}" title="${g.opponentOnline ? 'Active recently' : 'Away'}"></span>` : ''}${esc(p.username)}${you ? ' <span class="muted" style="font-weight:400">(you)</span>' : ''}</div><div class="captured">${cap[c]}${d > 0 ? `<span style="letter-spacing:0;font-size:.85rem"> +${d}</span>` : ''}</div></div><span class="badge">${c === 'w' ? 'White' : 'Black'}</span>`;
    };
    const top = orient === 'w' ? 'b' : 'w';
    $('pTop').innerHTML = bar(top); $('pTop').className = 'player' + (active && live.turn() === top ? ' active' : '');
    $('pBot').innerHTML = bar(orient); $('pBot').className = 'player' + (active && live.turn() === orient ? ' active' : '');
    // draw banner
    $('banner').innerHTML = active && g.drawOfferBy && g.you && g.drawOfferBy !== g.you
      ? '<div class="banner">Draw offered by your opponent.<div class="row" style="margin-top:8px"><button class="primary" data-a="accept_draw">Accept</button><button data-a="decline_draw">Decline</button></div></div>'
      : active && g.drawOfferBy === g.you ? '<div class="muted" style="text-align:center">Draw offer sent</div>' : '';
    // moves
    let rows = ''; for (let i = 0; i < g.moves.length; i += 2) rows += `<tr><td>${i / 2 + 1}.</td><td class="mv ${ply === i + 1 ? 'cur' : ''}" data-p="${i + 1}">${esc(g.moves[i])}</td><td class="mv ${ply === i + 2 ? 'cur' : ''}" data-p="${i + 2}">${esc(g.moves[i + 1] || '')}</td></tr>`;
    $('moves').innerHTML = `<table><tbody>${rows || '<tr><td colspan="3" class="muted" style="text-align:center;padding:12px">No moves yet</td></tr>'}</tbody></table>`;
    if (view === null) $('moves').scrollTop = 1e6;
    // actions
    $('actions').innerHTML = (active && g.you ? (confirmResign ? '<button class="danger" data-a="resign">Confirm resign</button>' : '<button data-a="ask-resign">Resign</button>') +
      `<button data-a="${g.drawOfferBy && g.drawOfferBy !== g.you ? 'accept_draw' : 'offer_draw'}" ${g.drawOfferBy === g.you ? 'disabled' : ''}>Offer draw</button>` : '') +
      '<button data-a="flip">Flip board</button><button data-a="pgn">Copy PGN</button>' + (confirmResign ? '<button data-a="cancel" class="linkish muted">Cancel resign</button>' : '');
    $('foot').textContent = boardPrefs().view === '3d' ? `${(PIECE_SETS.find((p) => p[0] === g.pieceSet) || [])[1]} · drag to rotate, scroll to zoom` : '';
  }

  $app.querySelector('.side').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a],[data-n],[data-p]'); if (!b || b.disabled) return;
    const n = g.moves.length, ply = view ?? n, setView = (p) => { view = p >= n ? null : Math.max(0, p); render(); };
    if (b.dataset.p) return g.moves[b.dataset.p - 1] && setView(Number(b.dataset.p));
    if (b.dataset.n) return setView({ start: 0, back: ply - 1, fwd: ply + 1, live: n }[b.dataset.n]);
    const a = b.dataset.a;
    if (a === 'ask-resign') { confirmResign = true; return render(); }
    if (a === 'cancel') { confirmResign = false; return render(); }
    if (a === 'flip') { orient = orient === 'w' ? 'b' : 'w'; return render(); }
    if (a === 'pgn') {
      const c = liveChess(); c.setHeader('Event', "Dave's Chess"); c.setHeader('White', g.white.username); c.setHeader('Black', g.black.username); c.setHeader('Result', g.result || '*');
      try { await navigator.clipboard.writeText(c.pgn()); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; }
      return setTimeout(() => { b.textContent = 'Copy PGN'; }, 1500);
    }
    act(a);
  });
  render();

  // realtime: Firebase pushes a tick after every saved move; fall back to slow polling of the visible tab
  let es = null, live = false;
  if (CONFIG.FIREBASE_URL) {
    es = new EventSource(`${CONFIG.FIREBASE_URL.replace(/\/$/, '')}/games/${encodeURIComponent(id)}.json`);
    let first = true;
    const onPut = () => { live = true; if (first) { first = false; return; } refresh(); };
    es.addEventListener('put', onPut); es.addEventListener('patch', onPut);
    es.onerror = () => { live = false; };
  }
  let lastCall = Date.now();
  const poll = setInterval(() => {
    if (document.visibilityState !== 'visible' || busy) return;
    const waiting = g.status === 'active' && g.you && liveChess().turn() !== g.you;
    if (!live && waiting) { lastCall = Date.now(); refresh(); } // no push channel: check every 30s while waiting
    else if (Date.now() - lastCall > 180000) { lastCall = Date.now(); api('heartbeat').catch(() => {}); } // stay "active" so moves don't email you
  }, 30000);
  const vis = () => document.visibilityState === 'visible' && refresh();
  document.addEventListener('visibilitychange', vis);
  cleanup = () => { es?.close(); clearInterval(poll); document.removeEventListener('visibilitychange', vis); board.destroy(); unlook(); };
}

// ---------- invites ----------
async function viewInvites() {
  $app.innerHTML = `<h1>Invites</h1><div class="card" style="max-width:560px"><form id="f">
    <label for="email">Email (optional, sends the invite)</label><input id="email" name="email" type="email" placeholder="friend@example.com">
    <label for="note">Note (optional, only you see it)</label><input id="note" name="note" placeholder="e.g. Uncle Bob">
    <div class="error" id="err"></div><button class="primary full" id="go">Create invite link</button></form><div id="made"></div></div>
    <h2>All invites</h2><div style="overflow-x:auto"><table class="data"><thead><tr><th>For</th><th>Status</th><th></th><th></th></tr></thead><tbody id="list"><tr><td colspan="4" class="muted">Loading…</td></tr></tbody></table></div>`;
  const $ = (x) => document.getElementById(x);
  const load = async () => {
    const { invites } = await api('listInvites');
    $('list').innerHTML = invites.map((i) => {
      const expired = new Date(i.expiresAt) < new Date(), open = !i.usedBy && !i.revoked && !expired;
      const st = i.usedBy ? `Joined as ${esc(i.usedBy)}` : i.revoked ? 'Revoked' : expired ? 'Expired' : `Open until ${new Date(i.expiresAt).toLocaleDateString()}`;
      return `<tr><td>${esc(i.note || i.email || '—')}${i.note && i.email ? `<div class="muted">${esc(i.email)}</div>` : ''}</td><td>${st}</td><td>${open ? `<button data-copy="${esc(i.url)}">Copy</button>` : ''}</td><td>${open ? `<button class="danger" data-revoke="${esc(i.token)}">Revoke</button>` : ''}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="muted">No invites yet</td></tr>';
  };
  $('list').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.copy) { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch {} }
    if (b.dataset.revoke) { b.disabled = true; await api('revokeInvite', { invite: b.dataset.revoke }); load(); }
  };
  $('f').onsubmit = async (e) => {
    e.preventDefault(); $('err').textContent = ''; $('go').disabled = true;
    const email = $('email').value.trim();
    try {
      const r = await api('createInvite', { email, note: $('note').value });
      const msg = `Join me for a game of chess: ${r.url}`;
      $('made').innerHTML = `<div style="margin-top:18px">${email ? `<p class="ok">Invite emailed to ${esc(email)}.</p>` : ''}<div class="invite-url">${esc(r.url)}</div>
        <div class="row" style="margin-top:10px"><button id="cp">Copy link</button><a class="btn" href="sms:?&body=${encodeURIComponent(msg)}">Send by text</a><a class="btn" href="mailto:?subject=${encodeURIComponent('Chess game invite')}&body=${encodeURIComponent(msg)}">Open in mail app</a></div></div>`;
      $('cp').onclick = async () => { try { await navigator.clipboard.writeText(r.url); $('cp').textContent = 'Copied'; } catch {} };
      e.target.reset(); load();
    } catch (x) { $('err').textContent = x.message; }
    $('go').disabled = false;
  };
  load().catch((x) => fatal(x));
}

// ---------- settings ----------
function viewSettings() {
  $app.innerHTML = `<div class="card narrow"><h1>Settings</h1><p class="muted">Signed in as <strong>${esc(me.username)}</strong></p>
    <form id="f1"><label for="em">Email</label><input id="em" type="email" value="${esc(me.email)}">
    <label style="display:flex;gap:8px;align-items:center;color:var(--text)"><input id="nt" type="checkbox" ${me.notify ? 'checked' : ''} style="width:auto"> Email me when my opponent moves</label>
    <button class="primary full">Save</button></form>
    <h2>Change password</h2><form id="f2"><label for="cur">Current password</label><input id="cur" type="password" autocomplete="current-password" required>
    <label for="nw">New password (8+ chars)</label><input id="nw" type="password" autocomplete="new-password" required><button class="full">Change password</button></form>
    <div id="msg" style="margin-top:12px"></div></div>`;
  const $ = (x) => document.getElementById(x);
  const save = async (data, form) => {
    try { me = (await api('settings', data)).user; $('msg').className = 'ok'; $('msg').textContent = 'Saved'; if (form) form.reset(); }
    catch (x) { $('msg').className = 'error'; $('msg').textContent = x.message; }
  };
  $('f1').onsubmit = (e) => { e.preventDefault(); save({ email: $('em').value, notify: $('nt').checked }); };
  $('f2').onsubmit = (e) => { e.preventDefault(); save({ currentPassword: $('cur').value, newPassword: $('nw').value }, e.target); };
}

route();
