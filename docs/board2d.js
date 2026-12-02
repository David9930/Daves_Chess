// Flat 2D board: CSS squares + SVG pieces, so it is pixel-sharp at any size or screen density.
// Same API as board3d.js: create(host, prefs) -> { update(opts), destroy() }. Tap-to-move and drag-to-move.
const FILES = 'abcdefgh';

export function create(host, prefs) {
  const [, , light, dark] = prefs.theme, set = prefs.pieces;
  const root = document.createElement('div'); root.className = 'b2'; root.style.setProperty('--l', light); root.style.setProperty('--d', dark);
  const sqLayer = document.createElement('div'); sqLayer.className = 'b2sq';
  const pcLayer = document.createElement('div'); pcLayer.className = 'b2pc';
  root.append(sqLayer, pcLayer); host.appendChild(root);
  const cells = {};
  for (let i = 0; i < 64; i++) { const d = document.createElement('div'); sqLayer.appendChild(d); cells[i] = d; }

  let o = { board: [], orientation: 'w', lastMove: null, check: null, selectable: () => false, targets: () => [], onMove: null };
  let selected = null, drag = null, imgs = {};

  const xy = (sq) => { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return o.orientation === 'w' ? [f, 7 - r] : [7 - f, r]; };
  const sqAt = (x, y) => (o.orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1));
  const place = (el, sq) => { const [x, y] = xy(sq); el.style.transform = `translate(${x * 100}%, ${y * 100}%)`; };

  function squares() {
    const occ = new Set(); o.board.forEach((r) => r.forEach((p) => p && occ.add(p.square)));
    const tg = selected ? new Set(o.targets(selected)) : new Set();
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sq = sqAt(x, y), el = cells[y * 8 + x], cls = ['s', (x + y) % 2 ? 'dk' : 'lt'];
      if (o.lastMove && (o.lastMove.from === sq || o.lastMove.to === sq)) cls.push('last');
      if (sq === selected) cls.push('sel');
      if (sq === o.check) cls.push('chk');
      if (tg.has(sq)) cls.push(occ.has(sq) ? 'cap' : 'tgt');
      el.className = cls.join(' ');
      let coord = '';
      if (x === 0) coord += `<i class="rk">${sq[1]}</i>`;
      if (y === 7) coord += `<i class="fl">${sq[0]}</i>`;
      if (el.innerHTML !== coord) el.innerHTML = coord;
    }
  }
  function pieces(animate) {
    pcLayer.textContent = ''; imgs = {};
    o.board.forEach((row) => row.forEach((p) => {
      if (!p) return;
      const im = document.createElement('img'); im.src = `./pieces/${set}/${p.color}${p.type.toUpperCase()}.svg`; im.alt = ''; im.draggable = false;
      imgs[p.square] = im; pcLayer.appendChild(im);
      if (animate && o.lastMove?.to === p.square) {
        place(im, o.lastMove.from);
        requestAnimationFrame(() => requestAnimationFrame(() => { im.classList.add('mv'); place(im, p.square); }));
      } else place(im, p.square);
    }));
  }

  const squareFromEvent = (e) => {
    const r = root.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8);
    return x < 0 || y < 0 || x > 7 || y > 7 ? null : sqAt(x, y);
  };
  const move = (from, to) => { selected = null; squares(); o.onMove(from, to); };
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const sq = squareFromEvent(e); if (!sq || !o.onMove) { selected = null; squares(); return; }
    if (selected && selected !== sq && o.targets(selected).includes(sq)) { move(selected, sq); return; }
    if (o.selectable(sq)) {
      const reselect = selected === sq; selected = sq; squares();
      drag = { sq, x: e.clientX, y: e.clientY, on: false, reselect, im: imgs[sq] }; root.setPointerCapture(e.pointerId);
    } else { selected = null; squares(); }
  });
  root.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    drag.on = true; const r = root.getBoundingClientRect(), s = r.width / 8;
    drag.im.classList.add('drag'); drag.im.style.transform = `translate(${e.clientX - r.left - s / 2}px, ${e.clientY - r.top - s / 2}px) scale(1.1)`;
  });
  const end = (e) => {
    if (!drag) return; const d = drag; drag = null;
    d.im.classList.remove('drag'); place(d.im, d.sq);
    const sq = e.type === 'pointerup' ? squareFromEvent(e) : null;
    if (d.on && sq && sq !== d.sq && o.targets(d.sq).includes(sq)) move(d.sq, sq);
    else if (!d.on && d.reselect) { selected = null; squares(); } // tap the selected piece again to deselect
  };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);

  return {
    update(next) {
      const prev = JSON.stringify([o.board, o.orientation]);
      o = { ...o, ...next };
      if (JSON.stringify([o.board, o.orientation]) !== prev) { if (!drag) pieces(!!next.animate); selected = null; }
      if (!o.onMove) selected = null;
      squares();
    },
    destroy() { root.remove(); },
  };
}
