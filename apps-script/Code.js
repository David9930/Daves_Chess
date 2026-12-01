/**
 * Dave's Chess backend for Google Apps Script.
 * Bound to a Google Sheet (Extensions > Apps Script). The Sheet is the permanent record.
 * Deploy as a Web app: Execute as "Me", Who has access "Anyone".
 *
 * Script properties (Project Settings > Script properties):
 *   SETUP_TOKEN      required once, to create the admin account
 *   APP_URL          GitHub Pages URL, e.g. https://david9930.github.io/Daves_Chess/
 *   FIREBASE_URL     optional, e.g. https://daves-chess-default-rtdb.firebaseio.com
 *   FIREBASE_SECRET  optional, Realtime Database secret (used to write move pings)
 */

const SHEETS = {
  Users: ['id', 'username', 'email', 'salt', 'hash', 'isAdmin', 'notify', 'createdAt'],
  Sessions: ['tokenHash', 'userId', 'expiresAt'],
  Invites: ['token', 'createdBy', 'email', 'note', 'expiresAt', 'usedBy', 'usedAt', 'revoked', 'createdAt'],
  Games: ['id', 'whiteId', 'blackId', 'createdBy', 'pieceSet', 'status', 'result', 'termination', 'fen', 'drawOfferBy', 'moves', 'createdAt', 'updatedAt'],
  Moves: ['gameId', 'ply', 'san', 'uci', 'userId', 'at'],
};
const PIECE_SETS = ['staunton', 'wood', 'marble', 'glass', 'metal', 'minimal'];
const SESSION_DAYS = 60, INVITE_DAYS = 14, HASH_ROUNDS = 1500, AWAY_MS = 4 * 60 * 1000;
const TERM = { checkmate: 'checkmate', resignation: 'resignation', stalemate: 'stalemate', threefold: 'threefold repetition', 'fifty-move': 'the 50-move rule', insufficient: 'insufficient material', agreement: 'agreement' };

// ---------- entry points ----------
function doGet() {
  return out({ ok: true, service: "Dave's Chess API" });
}

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents || '{}'); } catch (x) { return out({ error: 'Bad request' }); }
  try {
    ensureSheets();
    const fn = ACTIONS[req.action];
    if (!fn) return out({ error: 'Unknown action' });
    return out(fn(req) || { ok: true });
  } catch (x) {
    if (x && x.userError) return out({ error: x.message, code: x.code || 400 });
    console.error(x && x.stack || x);
    return out({ error: 'Server error' });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail(msg, code) { const e = new Error(msg); e.userError = true; e.code = code || 400; throw e; }

// ---------- sheet helpers ----------
function ss() { return SpreadsheetApp.getActiveSpreadsheet(); }

function ensureSheets() {
  const cache = CacheService.getScriptCache();
  if (cache.get('sheets_ok') === '2') return;
  for (const name in SHEETS) {
    let sh = ss().getSheetByName(name);
    if (!sh) { sh = ss().insertSheet(name); sh.appendRow(SHEETS[name]); sh.setFrozenRows(1); }
    // plain text everywhere so ids, tokens and dates are never auto-converted
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@');
  }
  cache.put('sheets_ok', '2', 21600);
}

function rows(name) {
  const sh = ss().getSheetByName(name);
  const vals = sh.getDataRange().getValues();
  const head = SHEETS[name];
  const list = [];
  for (let i = 1; i < vals.length; i++) {
    const o = { _row: i + 1 };
    head.forEach((h, j) => { o[h] = vals[i][j]; });
    list.push(o);
  }
  return list;
}

function find(name, pred) { return rows(name).find(pred) || null; }

function append(name, obj) {
  ss().getSheetByName(name).appendRow(SHEETS[name].map((h) => (obj[h] === undefined ? '' : obj[h])));
}

function update(name, obj) {
  const head = SHEETS[name];
  ss().getSheetByName(name).getRange(obj._row, 1, 1, head.length).setValues([head.map((h) => (obj[h] === undefined ? '' : obj[h]))]);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

const truthy = (v) => v === true || v === 'TRUE' || v === 'true' || v === 1;
const now = () => new Date().toISOString();

// ---------- crypto ----------
function hex(bytes) { return bytes.map((b) => ((b + 256) % 256).toString(16).padStart(2, '0')).join(''); }
function sha(s) { return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function hashPassword(pw, salt) {
  let h = sha(salt + ':' + pw);
  for (let i = 0; i < HASH_ROUNDS; i++) h = sha(h + salt);
  return h;
}
function token() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

// ---------- auth ----------
const USERNAME_RE = /^[A-Za-z0-9_.-]{3,24}$/;
function checkCreds(username, password) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username)) fail('Username must be 3-24 chars: letters, numbers, _ . -');
  if (typeof password !== 'string' || password.length < 8) fail('Password must be at least 8 characters');
}

function newSession(userId) {
  const t = token();
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  append('Sessions', { tokenHash: sha(t), userId, expiresAt: exp });
  return t;
}

function userFrom(req) {
  if (!req.token) fail('Not signed in', 401);
  const h = sha(String(req.token));
  const s = find('Sessions', (r) => r.tokenHash === h);
  if (!s || new Date(s.expiresAt) < new Date()) fail('Not signed in', 401);
  const u = find('Users', (r) => Number(r.id) === Number(s.userId));
  if (!u) fail('Not signed in', 401);
  CacheService.getScriptCache().put('seen_' + u.id, String(Date.now()), 3600);
  return u;
}

function publicUser(u) {
  return { id: Number(u.id), username: u.username, email: u.email || '', isAdmin: truthy(u.isAdmin), notify: truthy(u.notify) };
}

// ---------- email + realtime ----------
function appUrl() { return (PropertiesService.getScriptProperties().getProperty('APP_URL') || '').replace(/\/?$/, '/'); }
function gameLink(id) { return appUrl() + '#/game/' + id; }

function sendMail(to, subject, body) {
  if (!to) return;
  try {
    if (MailApp.getRemainingDailyQuota() < 1) { console.warn('Email quota used up'); return; }
    MailApp.sendEmail({ to, subject, body, name: "Dave's Chess" });
  } catch (x) { console.error('mail failed', x); }
}

function notifyUser(userId, subject, body, onlyIfAway) {
  const u = find('Users', (r) => Number(r.id) === Number(userId));
  if (!u || !u.email || !truthy(u.notify)) return;
  if (onlyIfAway) {
    const seen = Number(CacheService.getScriptCache().get('seen_' + userId) || 0);
    if (Date.now() - seen < AWAY_MS) return; // they're active, the board updates live
  }
  sendMail(u.email, subject, body);
}

function ping(gameId, ply) {
  const p = PropertiesService.getScriptProperties();
  const base = p.getProperty('FIREBASE_URL'), secret = p.getProperty('FIREBASE_SECRET');
  if (!base) return;
  try {
    UrlFetchApp.fetch(base.replace(/\/$/, '') + '/games/' + gameId + '.json' + (secret ? '?auth=' + encodeURIComponent(secret) : ''), {
      method: 'put', contentType: 'application/json', payload: JSON.stringify({ ply, t: Date.now() }), muteHttpExceptions: true,
    });
  } catch (x) { console.error('firebase ping failed', x); }
}

// ---------- games ----------
function replay(g) {
  const c = new ChessLib.Chess();
  const list = String(g.moves || '').split(' ').filter(Boolean);
  for (const m of list) c.move(m);
  return { chess: c, list };
}

function outcome(c) {
  if (c.isCheckmate()) return { result: c.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  if (c.isStalemate()) return { result: '1/2-1/2', termination: 'stalemate' };
  if (c.isInsufficientMaterial()) return { result: '1/2-1/2', termination: 'insufficient' };
  if (c.isThreefoldRepetition()) return { result: '1/2-1/2', termination: 'threefold' };
  if (c.isDrawByFiftyMoves()) return { result: '1/2-1/2', termination: 'fifty-move' };
  return null;
}

function gameState(g, viewer, users) {
  users = users || rows('Users');
  const name = (id) => (users.find((u) => Number(u.id) === Number(id)) || {}).username || '?';
  const you = Number(g.whiteId) === viewer.id ? 'w' : Number(g.blackId) === viewer.id ? 'b' : null;
  const oppId = you === 'w' ? g.blackId : g.whiteId;
  const seen = Number(CacheService.getScriptCache().get('seen_' + oppId) || 0);
  return {
    id: g.id, white: { id: Number(g.whiteId), username: name(g.whiteId) }, black: { id: Number(g.blackId), username: name(g.blackId) },
    you, pieceSet: g.pieceSet, status: g.status, result: g.result || null, termination: g.termination || null, fen: g.fen,
    moves: String(g.moves || '').split(' ').filter(Boolean),
    drawOfferBy: g.drawOfferBy === '' ? null : Number(g.drawOfferBy) === Number(g.whiteId) ? 'w' : 'b',
    opponentOnline: Date.now() - seen < AWAY_MS, updatedAt: g.updatedAt, createdAt: g.createdAt,
  };
}

function loadGame(id, user) {
  const g = find('Games', (r) => r.id === id);
  if (!g) fail('Game not found', 404);
  const me = Number(user.id);
  if (Number(g.whiteId) !== me && Number(g.blackId) !== me) fail('Game not found', 404);
  return g;
}

// ---------- actions ----------
const ACTIONS = {
  status() {
    return { needsSetup: rows('Users').length === 0 };
  },

  setup(req) {
    const need = PropertiesService.getScriptProperties().getProperty('SETUP_TOKEN');
    if (!need) fail('Set the SETUP_TOKEN script property first');
    if (req.setupToken !== need) fail('Invalid setup token', 403);
    checkCreds(req.username, req.password);
    return withLock(() => {
      if (rows('Users').length) fail('Setup already completed', 409);
      const salt = token();
      append('Users', { id: 1, username: req.username, email: String(req.email || '').trim(), salt, hash: hashPassword(req.password, salt), isAdmin: true, notify: true, createdAt: now() });
      return { token: newSession(1) };
    });
  },

  login(req) {
    const u = find('Users', (r) => String(r.username).toLowerCase() === String(req.username || '').trim().toLowerCase());
    if (!u || hashPassword(String(req.password || ''), u.salt) !== u.hash) fail('Wrong username or password', 401);
    return { token: newSession(Number(u.id)) };
  },

  logout(req) {
    const h = sha(String(req.token || ''));
    const s = find('Sessions', (r) => r.tokenHash === h);
    if (s) ss().getSheetByName('Sessions').deleteRow(s._row);
  },

  me(req) { return { user: publicUser(userFrom(req)) }; },

  inviteInfo(req) {
    const inv = find('Invites', (r) => r.token === req.invite);
    if (!inv || inv.usedBy !== '' || truthy(inv.revoked) || new Date(inv.expiresAt) < new Date()) return { valid: false };
    const by = find('Users', (r) => Number(r.id) === Number(inv.createdBy));
    return { valid: true, inviter: by ? by.username : '', email: inv.email || '' };
  },

  register(req) {
    checkCreds(req.username, req.password);
    const email = String(req.email || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) fail('Enter a valid email (used for move notifications)');
    return withLock(() => {
      const inv = find('Invites', (r) => r.token === req.invite);
      if (!inv || inv.usedBy !== '' || truthy(inv.revoked) || new Date(inv.expiresAt) < new Date()) fail('This invite link is invalid, used or expired', 410);
      const users = rows('Users');
      if (users.some((u) => String(u.username).toLowerCase() === req.username.toLowerCase())) fail('That username is taken');
      const id = users.reduce((m, u) => Math.max(m, Number(u.id)), 0) + 1;
      const salt = token();
      append('Users', { id, username: req.username, email, salt, hash: hashPassword(req.password, salt), isAdmin: false, notify: true, createdAt: now() });
      inv.usedBy = id; inv.usedAt = now();
      update('Invites', inv);
      return { token: newSession(id) };
    });
  },

  createInvite(req) {
    const u = userFrom(req);
    if (!truthy(u.isAdmin)) fail('Admins only', 403);
    const email = String(req.email || '').trim();
    if (email && !/^\S+@\S+\.\S+$/.test(email)) fail('Invalid email');
    const t = token().slice(0, 24);
    append('Invites', { token: t, createdBy: u.id, email, note: String(req.note || '').slice(0, 200), expiresAt: new Date(Date.now() + INVITE_DAYS * 864e5).toISOString(), usedBy: '', usedAt: '', revoked: false, createdAt: now() });
    const url = appUrl() + '#/invite/' + t;
    if (email) sendMail(email, u.username + ' invited you to play chess', u.username + " has invited you to play chess on Dave's Chess.\n\nCreate your account here (link expires in " + INVITE_DAYS + ' days):\n' + url);
    return { url, emailed: !!email };
  },

  listInvites(req) {
    const u = userFrom(req);
    if (!truthy(u.isAdmin)) fail('Admins only', 403);
    const users = rows('Users');
    return {
      invites: rows('Invites').reverse().slice(0, 100).map((i) => ({
        token: i.token, url: appUrl() + '#/invite/' + i.token, email: i.email, note: i.note, expiresAt: i.expiresAt, revoked: truthy(i.revoked),
        usedBy: i.usedBy === '' ? null : (users.find((x) => Number(x.id) === Number(i.usedBy)) || {}).username || '?',
      })),
    };
  },

  revokeInvite(req) {
    const u = userFrom(req);
    if (!truthy(u.isAdmin)) fail('Admins only', 403);
    withLock(() => {
      const inv = find('Invites', (r) => r.token === req.invite);
      if (inv && inv.usedBy === '') { inv.revoked = true; update('Invites', inv); }
    });
  },

  settings(req) {
    const u = userFrom(req);
    return withLock(() => {
      const me = find('Users', (r) => Number(r.id) === Number(u.id));
      if (typeof req.email === 'string') {
        if (req.email && !/^\S+@\S+\.\S+$/.test(req.email)) fail('Invalid email');
        me.email = req.email.trim();
      }
      if (typeof req.notify === 'boolean') me.notify = req.notify;
      if (req.newPassword) {
        if (String(req.newPassword).length < 8) fail('New password must be at least 8 characters');
        if (hashPassword(String(req.currentPassword || ''), me.salt) !== me.hash) fail('Current password is wrong', 403);
        me.salt = token(); me.hash = hashPassword(String(req.newPassword), me.salt);
      }
      update('Users', me);
      return { user: publicUser(me) };
    });
  },

  opponents(req) {
    const u = userFrom(req);
    return { users: rows('Users').filter((r) => Number(r.id) !== Number(u.id)).map((r) => ({ id: Number(r.id), username: r.username })) };
  },

  listGames(req) {
    const u = userFrom(req), me = Number(u.id), users = rows('Users');
    const games = rows('Games').filter((g) => Number(g.whiteId) === me || Number(g.blackId) === me)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .map((g) => {
        const s = gameState(g, publicUser(u), users);
        const turn = String(g.fen).split(' ')[1];
        return { ...s, yourTurn: s.status === 'active' && turn === s.you, drawOffered: s.status === 'active' && s.drawOfferBy && s.drawOfferBy !== s.you, opponentOnline: undefined };
      });
    return { games };
  },

  createGame(req) {
    const u = userFrom(req);
    if (PIECE_SETS.indexOf(req.pieceSet) < 0) fail('Pick a piece set');
    if (['w', 'b', 'random'].indexOf(req.color) < 0) fail('Pick a colour');
    const opp = find('Users', (r) => Number(r.id) === Number(req.opponentId));
    if (!opp || Number(opp.id) === Number(u.id)) fail('Pick a valid opponent');
    const color = req.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : req.color;
    const id = token().slice(0, 12);
    const t = now();
    append('Games', {
      id, whiteId: color === 'w' ? u.id : opp.id, blackId: color === 'w' ? opp.id : u.id, createdBy: u.id, pieceSet: req.pieceSet,
      status: 'active', result: '', termination: '', fen: new ChessLib.Chess().fen(), drawOfferBy: '', moves: '', createdAt: t, updatedAt: t,
    });
    notifyUser(opp.id, u.username + ' challenged you to a game', u.username + ' started a game with you. You play ' + (color === 'w' ? 'black' : 'white') + '.' + (color === 'b' ? " It's your move." : '') + '\n\n' + gameLink(id));
    return { id };
  },

  game(req) {
    const u = userFrom(req);
    return { game: gameState(loadGame(req.id, u), publicUser(u)) };
  },

  heartbeat(req) { userFrom(req); },

  move(req) {
    const u = userFrom(req), me = Number(u.id);
    const sq = /^[a-h][1-8]$/;
    if (!sq.test(req.from) || !sq.test(req.to)) fail('Bad squares');
    if (req.promotion && ['q', 'r', 'b', 'n'].indexOf(req.promotion) < 0) fail('Bad promotion');
    const res = withLock(() => {
      const g = loadGame(req.id, u);
      if (g.status !== 'active') fail('Game is over');
      const color = Number(g.whiteId) === me ? 'w' : 'b';
      const { chess, list } = replay(g);
      if (typeof req.ply === 'number' && req.ply !== list.length) fail('Position changed, reload', 409);
      if (chess.turn() !== color) fail('Not your turn');
      let mv;
      try { mv = chess.move({ from: req.from, to: req.to, promotion: req.promotion || 'q' }); } catch (x) { fail('Illegal move'); }
      list.push(mv.san);
      const end = outcome(chess);
      g.moves = list.join(' '); g.fen = chess.fen(); g.updatedAt = now();
      if (g.drawOfferBy !== '' && Number(g.drawOfferBy) !== me) g.drawOfferBy = '';
      if (end) { g.status = 'finished'; g.result = end.result; g.termination = end.termination; }
      update('Games', g);
      append('Moves', { gameId: g.id, ply: list.length, san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), userId: me, at: g.updatedAt });
      return { g, san: mv.san, ply: list.length, end, oppId: color === 'w' ? g.blackId : g.whiteId };
    });
    ping(res.g.id, res.ply);
    const n = Math.ceil(res.ply / 2), notation = n + (res.ply % 2 ? '. ' : '... ') + res.san;
    if (res.end) notifyUser(res.oppId, 'Game over: ' + res.end.result, u.username + ' played ' + notation + '. The game ended by ' + TERM[res.end.termination] + ' (' + res.end.result + ').\n\n' + gameLink(res.g.id));
    else notifyUser(res.oppId, u.username + ' played ' + notation + ' - your move', u.username + ' played ' + notation + ". It's your move.\n\n" + gameLink(res.g.id), true);
    return { game: gameState(res.g, publicUser(u)) };
  },

  gameAction(req) {
    const u = userFrom(req), me = Number(u.id);
    const r = withLock(() => {
      const g = loadGame(req.id, u);
      if (g.status !== 'active') fail('Game is over');
      const color = Number(g.whiteId) === me ? 'w' : 'b';
      const oppId = Number(color === 'w' ? g.blackId : g.whiteId);
      const offer = g.drawOfferBy === '' ? null : Number(g.drawOfferBy);
      let mail = null;
      if (req.type === 'resign') {
        g.status = 'finished'; g.result = color === 'w' ? '0-1' : '1-0'; g.termination = 'resignation'; g.drawOfferBy = '';
        mail = [u.username + ' resigned', u.username + ' resigned. You win!'];
      } else if (req.type === 'offer_draw') {
        if (offer === oppId) fail('Your opponent already offered a draw; accept it instead');
        g.drawOfferBy = me; mail = [u.username + ' offers a draw', u.username + ' offered a draw.'];
      } else if (req.type === 'accept_draw') {
        if (offer !== oppId) fail('No draw offer to accept');
        g.status = 'finished'; g.result = '1/2-1/2'; g.termination = 'agreement'; g.drawOfferBy = '';
        mail = ['Draw agreed', u.username + ' accepted your draw offer. Game drawn.'];
      } else if (req.type === 'decline_draw') {
        if (offer !== oppId) fail('No draw offer to decline');
        g.drawOfferBy = '';
      } else fail('Unknown action');
      g.updatedAt = now();
      update('Games', g);
      return { g, oppId, mail };
    });
    ping(r.g.id, String(r.g.moves).split(' ').filter(Boolean).length + ':' + req.type);
    if (r.mail) notifyUser(r.oppId, r.mail[0], r.mail[1] + '\n\n' + gameLink(r.g.id), req.type === 'offer_draw');
    return { game: gameState(r.g, publicUser(u)) };
  },
};

/** Run once from the editor to check the setup and grant permissions. */
function testSetup() {
  ensureSheets();
  const p = PropertiesService.getScriptProperties().getProperties();
  console.log('Sheets ready. SETUP_TOKEN set: ' + !!p.SETUP_TOKEN + ', APP_URL: ' + (p.APP_URL || '(missing)') + ', FIREBASE_URL: ' + (p.FIREBASE_URL || '(not set, polling fallback)'));
  console.log('Emails left today: ' + MailApp.getRemainingDailyQuota());
  ping('selftest', 0);
}
