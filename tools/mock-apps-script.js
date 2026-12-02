// Local stand-in for Google Apps Script + Sheets: runs apps-script/*.js against an in-memory sheet and serves docs/.
// Usage: node tools/mock-apps-script.js, then open http://localhost:8800 (setup token: tok). Emails and Firebase pings are logged.
const fs = require('fs'), http = require('http'), vm = require('vm'), crypto = require('crypto'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const sheets = {}, cache = {}, mails = [], pings = [];
function Sheet(name) { this.name = name; this.data = []; }
Sheet.prototype = {
  appendRow(r) { this.data.push(r.map((v) => v)); },
  setFrozenRows() {}, getMaxRows() { return Math.max(1000, this.data.length); },
  getDataRange() { const d = this.data; return { getValues: () => d.map((r) => r.slice()) }; },
  getRange(r, c, nr, nc) { const d = this.data; return { setNumberFormat() {}, setValues(v) { for (let i = 0; i < v.length; i++) { d[r - 1 + i] = d[r - 1 + i] || []; for (let j = 0; j < v[i].length; j++) d[r - 1 + i][c - 1 + j] = v[i][j]; } } }; },
  deleteRow(r) { this.data.splice(r - 1, 1); },
};
const props = { SETUP_TOKEN: 'tok', APP_URL: 'http://localhost:8800/', FIREBASE_URL: 'https://fake-rtdb.example', FIREBASE_SECRET: 's' };
const ctx = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = new Sheet(n)) }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, getProperties: () => props }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (a, s) => [...crypto.createHash('sha256').update(s, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
  },
  MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (m) => { mails.push(m); console.log('[mail]', m.to, '|', m.subject); } },
  UrlFetchApp: { fetch: (u, o) => { pings.push(u + ' ' + o.payload); console.log('[ping]', u.split('?')[0], o.payload); } },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType() { return this; }, s }) },
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(REPO + '/apps-script/ChessLib.js', 'utf8') + '\n' + fs.readFileSync(REPO + '/apps-script/Code.js', 'utf8') + '\nthis.doPost = doPost;', ctx);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url.startsWith('/exec')) {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      const t0 = Date.now(); const out = ctx.doPost({ postData: { contents: b } });
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(out.s);
      if (process.env.V) console.log('[api]', JSON.parse(b).action, Date.now() - t0 + 'ms', out.s.slice(0, 120));
    });
    return;
  }
  if (req.url === '/_debug') { res.end(JSON.stringify({ mails, pings, sheets: Object.fromEntries(Object.entries(sheets).map(([k, v]) => [k, v.data])) })); return; }
  let f = path.join(REPO, 'docs', req.url.split('?')[0].replace(/\/$/, '/index.html'));
  if (f.endsWith('config.js')) { res.writeHead(200, { 'content-type': types['.js'] }); res.end("export const CONFIG = { API_URL: '/exec', FIREBASE_URL: '' };"); return; }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' }); res.end(d); });
}).listen(8800, () => console.log('mock on 8800'));
