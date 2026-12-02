// Board front door: picks the 2D (SVG, always sharp) or 3D (three.js) renderer from this device's
// saved preference and keeps the same createBoard(host) -> { update(opts), destroy() } API.
// The look (view, board colours, 2D pieces) is per device; the per-game pieceSet is the 3D set.

export const PIECE_SETS = [['staunton', 'Classic Staunton', 'Ivory and ebony on a tournament board'], ['wood', 'Walnut & Maple', 'Hand-turned wood with visible grain'], ['marble', 'Marble', 'Carrara white and verde green stone'], ['glass', 'Glass', 'Clear and smoked glass on a mirrored board'], ['metal', 'Gold & Silver', 'Polished metal pieces'], ['minimal', 'Minimalist', 'Clean geometric shapes, matte finish']];

// [id, name, light, dark]
export const BOARD_THEMES = [
  ['brown', 'Brown', '#f0d9b5', '#b58863'], ['green', 'Green', '#ebecd0', '#739552'], ['blue', 'Blue', '#dee3e6', '#8ca2ad'],
  ['walnut', 'Walnut', '#e8c99b', '#8b5a34'], ['slate', 'Slate', '#d9dde1', '#7b8794'], ['purple', 'Purple', '#e5dcef', '#8c74ab'],
];
// SVG piece sets from lichess (see docs/pieces/LICENSE.md): [id, name]
export const PIECES_2D = [['cburnett', 'Classic'], ['merida', 'Merida'], ['chessnut', 'Chessnut'], ['celtic', 'Celtic'], ['fantasy', 'Fantasy']];

const KEY = { view: 'dc_view', theme: 'dc_theme2d', pieces: 'dc_pieces2d' };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
export function boardPrefs() {
  const view = get(KEY.view) || (matchMedia('(max-width: 900px)').matches ? '2d' : '3d');
  const theme = BOARD_THEMES.find((t) => t[0] === get(KEY.theme)) || BOARD_THEMES[0];
  const pieces = PIECES_2D.find((p) => p[0] === get(KEY.pieces)) || PIECES_2D[0];
  return { view: view === '3d' ? '3d' : '2d', theme, pieces: pieces[0] };
}
function setPref(k, v) { put(KEY[k], v); dispatchEvent(new Event('dc-board-prefs')); }

export function createBoard(host) {
  let impl = null, mounted = null, opts = {}, gen = 0, dead = false;
  async function mount() {
    const p = boardPrefs(), key = p.view === '2d' ? `2d|${p.theme[0]}|${p.pieces}` : '3d';
    if (key === mounted) return;
    const my = ++gen; mounted = key;
    impl?.destroy(); impl = null;
    host.classList.toggle('flat', p.view === '2d');
    const m = p.view === '2d' ? await import('./board2d.js') : await import('./board3d.js');
    if (my !== gen || dead) return;
    impl = m.create(host, p); impl.update({ ...opts, animate: false });
  }
  addEventListener('dc-board-prefs', mount); mount();
  return {
    update(next) { opts = { ...opts, ...next }; impl?.update(next); },
    destroy() { dead = true; gen++; removeEventListener('dc-board-prefs', mount); impl?.destroy(); impl = null; host.classList.remove('flat'); },
  };
}

// "Board look" picker. Call mountBoardLook(el) after putting <div id="..."></div> in the page.
export function mountBoardLook(el) {
  const draw = () => {
    const p = boardPrefs();
    el.innerHTML = `<details class="look"${el.dataset.open ? ' open' : ''}><summary>Board look</summary>
      <div class="seg" data-k="view">${[['2d', '2D (sharpest)'], ['3d', '3D']].map(([v, l]) => `<button type="button" data-v="${v}" class="${p.view === v ? 'sel' : ''}">${l}</button>`).join('')}</div>
      <div class="lookrow" data-k="theme" ${p.view === '3d' ? 'hidden' : ''}>${BOARD_THEMES.map(([id, n, l, d]) => `<button type="button" data-v="${id}" title="${n}" class="swatch ${p.theme[0] === id ? 'sel' : ''}" style="--l:${l};--d:${d}"></button>`).join('')}</div>
      <div class="lookrow" data-k="pieces" ${p.view === '3d' ? 'hidden' : ''}>${PIECES_2D.map(([id, n]) => `<button type="button" data-v="${id}" title="${n}" class="pc ${p.pieces === id ? 'sel' : ''}"><img src="./pieces/${id}/wN.svg" alt="${n}"></button>`).join('')}</div>
      ${p.view === '3d' ? '<div class="muted" style="font-size:.8rem">3D pieces come from the game\'s piece set.</div>' : ''}</details>`;
  };
  el.onclick = (e) => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    el.dataset.open = '1'; setPref(b.parentElement.dataset.k, b.dataset.v);
  };
  addEventListener('dc-board-prefs', draw); draw();
  return () => removeEventListener('dc-board-prefs', draw);
}
