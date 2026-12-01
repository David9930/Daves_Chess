// 3D chess board (three.js). Shared by the static app; same look as demo/index.html.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const PIECE_SETS = [['staunton', 'Classic Staunton', 'Ivory and ebony on a tournament board'], ['wood', 'Walnut & Maple', 'Hand-turned wood with visible grain'], ['marble', 'Marble', 'Carrara white and verde green stone'], ['glass', 'Glass', 'Clear and smoked glass on a mirrored board'], ['metal', 'Gold & Silver', 'Polished metal pieces'], ['minimal', 'Minimalist', 'Clean geometric shapes, matte finish']];
const FILES = 'abcdefgh';

// ---------- textures ----------
let seed = 7; const rnd = () => ((seed = seed * 16807 % 2147483647) - 1) / 2147483646;
function cv(n = 512) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
function wood(base, grain) {
  const [c, x] = cv(); x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) { const px = rnd() * 512, amp = 2 + rnd() * 6, f = .004 + rnd() * .01; x.strokeStyle = grain; x.globalAlpha = .08 + rnd() * .25; x.lineWidth = .5 + rnd() * 2.5; x.beginPath(); for (let y = 0; y <= 512; y += 8) x.lineTo(px + Math.sin(y * f + i) * amp, y); x.stroke(); }
  return tex(c);
}
function marble(base, vein, vein2) {
  const [c, x] = cv(); x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) { x.fillStyle = vein2; x.globalAlpha = rnd() * .06; x.beginPath(); x.arc(rnd() * 512, rnd() * 512, 4 + rnd() * 30, 0, 7); x.fill(); }
  x.filter = 'blur(1px)';
  for (let i = 0; i < 18; i++) { x.strokeStyle = i % 3 ? vein : vein2; x.globalAlpha = .25 + rnd() * .5; x.lineWidth = .6 + rnd() * 2.2; let px = rnd() * 512, py = rnd() * 512; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 14; s++) { px += (rnd() - .3) * 70; py += (rnd() - .5) * 70; x.lineTo(px, py); } x.stroke(); }
  x.filter = 'none'; return tex(c);
}
const S = (o) => new THREE.MeshStandardMaterial(o), P = (o) => new THREE.MeshPhysicalMaterial(o);
function theme(id) {
  seed = 7;
  if (id === 'wood') return { w: P({ map: wood('#d9b27a', '#8a5a2b'), roughness: .45, clearcoat: .5 }), b: P({ map: wood('#5b3920', '#24140a'), roughness: .4, clearcoat: .5 }),
    light: P({ map: wood('#e2c08f', '#9a6a3a'), roughness: .5, clearcoat: .35 }), dark: P({ map: wood('#6b4425', '#2a170b'), roughness: .5, clearcoat: .35 }),
    frame: S({ map: wood('#3d2413', '#150a04'), roughness: .5 }), label: '#e6cfa6', bg: '#1a120c', env: .6, textured: true };
  if (id === 'marble') return { w: P({ map: marble('#f1efe9', '#9a9a98', '#c9c6c0'), roughness: .18, clearcoat: .8 }), b: P({ map: marble('#173b2c', '#6fa58b', '#0b2017'), roughness: .18, clearcoat: .8 }),
    light: P({ map: marble('#ebe8e1', '#8f8d88', '#cfcac2'), roughness: .15, clearcoat: .9 }), dark: P({ map: marble('#1e4434', '#78ad93', '#0e2a1e'), roughness: .15, clearcoat: .9 }),
    frame: P({ map: marble('#2a2a2a', '#777', '#111'), roughness: .2, clearcoat: .8 }), label: '#d9d4c8', bg: '#121514', env: .8, textured: true };
  if (id === 'glass') return { w: P({ color: '#fff', transmission: 1, thickness: .6, roughness: .04, ior: 1.5, attenuationColor: new THREE.Color('#e8f4ff'), attenuationDistance: 2 }),
    b: P({ color: '#5a6470', transmission: .95, thickness: .6, roughness: .06, ior: 1.5, attenuationColor: new THREE.Color('#2a3038'), attenuationDistance: .6 }),
    light: P({ color: '#c8d2dc', metalness: .4, roughness: .08, clearcoat: 1 }), dark: P({ color: '#1c2229', metalness: .5, roughness: .08, clearcoat: 1 }),
    frame: P({ color: '#0e1216', metalness: .7, roughness: .15, clearcoat: 1 }), label: '#b9c6d3', bg: '#0b0e12', env: 1.2 };
  if (id === 'metal') return { w: S({ color: '#d4d7db', metalness: 1, roughness: .18 }), b: S({ color: '#d4a83a', metalness: 1, roughness: .22 }),
    light: S({ color: '#8b8b88', metalness: .6, roughness: .35 }), dark: S({ color: '#262625', metalness: .6, roughness: .35 }),
    frame: S({ color: '#141414', metalness: .8, roughness: .3 }), label: '#c9b27a', bg: '#0e0e0d', env: 1.3 };
  if (id === 'minimal') return { w: S({ color: '#f4f2ec', roughness: .85 }), b: S({ color: '#2e2e2e', roughness: .85 }),
    light: S({ color: '#e2ddd0', roughness: .95 }), dark: S({ color: '#7d8c80', roughness: .95 }),
    frame: S({ color: '#3a3a38', roughness: .9 }), label: '#e2ddd0', bg: '#1b1c1b', env: .5, minimal: true };
  return { w: P({ color: '#efe4cc', roughness: .32, clearcoat: .6, clearcoatRoughness: .2 }), b: P({ color: '#1c1916', roughness: .28, clearcoat: .8, clearcoatRoughness: .15 }),
    light: S({ color: '#e9d4a8', roughness: .55 }), dark: S({ color: '#8b5a34', roughness: .55 }),
    frame: S({ color: '#3b2414', roughness: .5 }), label: '#e9d4a8', bg: '#16130f', env: .7 };
}

// ---------- piece geometry ----------
const arc = (cx, cy, r, a0, a1, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [Math.max(0, cx + r * Math.cos(a)), cy + r * Math.sin(a)]; });
const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40);
const BASE = [[0, 0], [.36, 0], [.37, .03], [.37, .07], [.33, .1], [.34, .13], [.28, .16]];
const at = (g, x, y, z) => (g.translate(x, y, z), g);
function staunton(t) {
  if (t === 'p') return [lathe([...BASE, [.2, .2], [.14, .32], [.11, .42], [.18, .45], [.18, .48], [.11, .5], ...arc(0, .62, .15, -Math.PI / 2 + .6, Math.PI / 2)])];
  if (t === 'r') return [lathe([...BASE, [.24, .2], [.21, .32], [.2, .6], [.25, .63], [.27, .66], [.27, .8], [.19, .8], [.19, .74], [0, .74]]),
    ...Array.from({ length: 6 }, (_, i) => at(new THREE.BoxGeometry(.08, .08, .1), 0, .84, .23).rotateY(i * Math.PI / 3))];
  if (t === 'b') return [lathe([...BASE, [.2, .22], [.13, .45], [.11, .6], [.19, .63], [.19, .66], [.12, .68], [.12, .7], [.15, .74], [.17, .8], [.16, .88], [.12, .96], [.05, 1.01], [.04, 1.02], ...arc(0, 1.06, .045, -Math.PI / 2, Math.PI / 2, 6)])];
  if (t === 'q') return [lathe([...BASE, [.22, .22], [.14, .5], [.12, .72], [.21, .76], [.21, .8], [.13, .82], [.14, .86], [.24, 1.02], [.22, 1.05], [.12, 1.06], ...arc(0, 1.08, .08, -.2, Math.PI / 2, 6), [0, 1.16], ...arc(0, 1.2, .055, -Math.PI / 2, Math.PI / 2, 6)]),
    ...Array.from({ length: 9 }, (_, i) => { const a = i / 9 * Math.PI * 2; return at(new THREE.SphereGeometry(.035, 10, 8), Math.cos(a) * .225, 1.06, Math.sin(a) * .225); })];
  if (t === 'k') return [lathe([...BASE, [.23, .22], [.15, .5], [.13, .78], [.22, .82], [.22, .86], [.14, .88], [.15, .92], [.22, 1.08], [.2, 1.12], [.08, 1.14], [.07, 1.17], [0, 1.17]]),
    at(new THREE.BoxGeometry(.07, .24, .07), 0, 1.28, 0), at(new THREE.BoxGeometry(.2, .07, .07), 0, 1.3, 0)];
  const s = new THREE.Shape();
  s.moveTo(-.2, 0); s.lineTo(.2, 0); s.lineTo(.12, .16); s.quadraticCurveTo(.1, .28, .28, .36); s.lineTo(.33, .44);
  s.quadraticCurveTo(.3, .52, .15, .58); s.lineTo(.09, .7); s.lineTo(.02, .6); s.quadraticCurveTo(-.22, .56, -.24, .22); s.lineTo(-.2, 0);
  return [lathe([...BASE, [.25, .2], [.22, .26], [0, .26]]),
    at(new THREE.ExtrudeGeometry(s, { depth: .22, bevelEnabled: true, bevelThickness: .04, bevelSize: .035, bevelSegments: 3, curveSegments: 10 }), 0, .24, -.11)];
}
function minimal(t) {
  const cyl = (a, b, h) => at(new THREE.CylinderGeometry(a, b, h, 40), 0, h / 2, 0), sph = (r, y) => at(new THREE.SphereGeometry(r, 32, 16), 0, y, 0);
  if (t === 'p') return [cyl(.18, .3, .42), sph(.16, .55)];
  if (t === 'r') return [cyl(.28, .3, .8)];
  if (t === 'b') return [at(new THREE.ConeGeometry(.3, .95, 40), 0, .475, 0), sph(.07, 1)];
  if (t === 'q') return [cyl(.16, .32, .95), sph(.2, 1.05)];
  if (t === 'k') return [cyl(.18, .32, 1.05), at(new THREE.BoxGeometry(.22, .22, .22).rotateY(Math.PI / 4), 0, 1.18, 0)];
  return [cyl(.2, .3, .55), at(new THREE.BoxGeometry(.46, .3, .24), .1, .65, 0)];
}
const geoCache = new Map();
function piece(t, c, mat, mini) {
  const k = (mini ? 'm' : 's') + t;
  if (!geoCache.has(k)) geoCache.set(k, mini ? minimal(t) : staunton(t));
  const g = new THREE.Group();
  for (const geo of geoCache.get(k)) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  if (t === 'n') g.rotation.y = (c === 'w' ? Math.PI / 2 : -Math.PI / 2) - .75;
  return g;
}


const pos = (sq) => new THREE.Vector3(FILES.indexOf(sq[0]) - 3.5, 0, 3.5 - (+sq[1] - 1));

/**
 * createBoard(host) -> { update(opts), destroy() }
 * opts: { board: chess.board(), orientation: 'w'|'b', pieceSet, lastMove: {from,to}|null, check: square|null,
 *         selectable(sq) -> bool, targets(sq) -> [sq], onMove(from, to) | null, animate: bool }
 */
export function createBoard(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, enablePan: false, minDistance: 8, maxDistance: 22, minPolarAngle: .05, maxPolarAngle: 1.2 });
  scene.add(new THREE.HemisphereLight('#fff6e8', '#20180f', .6));
  const sun = new THREE.DirectionalLight('#fff4e0', 1.7); sun.position.set(-5, 12, 6); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .02; scene.add(sun);
  const fill = new THREE.DirectionalLight('#cfe0ff', .5); fill.position.set(6, 6, -6); scene.add(fill);
  const boardG = new THREE.Group(), pieceG = new THREE.Group(), hlG = new THREE.Group(), labelG = new THREE.Group();
  scene.add(boardG, pieceG, hlG, labelG);

  let o = { board: [], orientation: 'w', pieceSet: null, lastMove: null, check: null, selectable: () => false, targets: () => [], onMove: null };
  let T = null, selected = null, anim = null, dirty = true, curSet = null, curOrient = null, raf = 0;

  function buildBoard() {
    boardG.clear(); T = theme(o.pieceSet); curSet = o.pieceSet;
    scene.background = new THREE.Color(T.bg); scene.environmentIntensity = T.env;
    const sq = new THREE.BoxGeometry(1, .2, 1);
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
      let mat = (f + r) % 2 ? T.light : T.dark;
      if (T.textured) { mat = mat.clone(); const t = mat.map.clone(); t.offset.set((f * 37 + r * 11) % 8 / 8, (f * 13 + r * 29) % 8 / 8); t.repeat.set(.35, .35); t.rotation = (f + r) % 2 ? 0 : Math.PI / 2; t.needsUpdate = true; mat.map = t; }
      const m = new THREE.Mesh(sq, mat); m.position.set(f - 3.5, -.1, 3.5 - r); m.receiveShadow = true; m.userData.square = FILES[f] + (r + 1); boardG.add(m);
    }
    const fr = new THREE.Mesh(new THREE.BoxGeometry(9.2, .4, 9.2), T.frame); fr.position.y = -.22; fr.receiveShadow = true; boardG.add(fr);
    const tb = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShadowMaterial({ opacity: .35 })); tb.rotation.x = -Math.PI / 2; tb.position.y = -.42; tb.receiveShadow = true; boardG.add(tb);
    labels();
  }
  function labels() {
    labelG.clear(); const flip = o.orientation === 'b', geo = new THREE.PlaneGeometry(.34, .34);
    const put = (txt, x, z) => {
      const [c, g] = cv(64); g.fillStyle = T.label; g.font = '600 40px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 32, 34);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; if (flip) m.rotation.z = Math.PI; m.position.set(x, 0, z); labelG.add(m);
    };
    for (let i = 0; i < 8; i++) { put(FILES[i], i - 3.5, flip ? -4.3 : 4.3); put(String(i + 1), flip ? 4.3 : -4.3, 3.5 - i); }
    dirty = true;
  }
  function pieces(animate) {
    pieceG.clear(); anim = null;
    o.board.forEach((row) => row.forEach((p) => {
      if (!p) return;
      const g = piece(p.type, p.color, T[p.color], !!T.minimal); g.position.copy(pos(p.square)); g.userData.square = p.square; pieceG.add(g);
      if (animate && o.lastMove && o.lastMove.to === p.square) { anim = { obj: g, from: pos(o.lastMove.from), to: pos(p.square), t0: performance.now() }; g.position.copy(anim.from); }
    }));
    dirty = true;
  }
  function highlights() {
    hlG.clear();
    const add = (sq, color, op, kind) => {
      const geo = kind === 'dot' ? new THREE.CircleGeometry(.15, 32) : kind === 'ring' ? new THREE.RingGeometry(.38, .47, 40) : kind === 'glow' ? new THREE.CircleGeometry(.48, 40) : new THREE.PlaneGeometry(1, 1);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.copy(pos(sq)); m.position.y = kind ? .004 : .002; hlG.add(m);
    };
    if (o.lastMove) { add(o.lastMove.from, '#f2d04a', .28); add(o.lastMove.to, '#f2d04a', .38); }
    if (o.check) add(o.check, '#ff2a1a', .55, 'glow');
    if (selected) {
      add(selected, '#4fc36b', .45);
      const occ = new Set(); o.board.forEach((r) => r.forEach((p) => p && occ.add(p.square)));
      for (const t of o.targets(selected)) add(t, '#1f9e45', .6, occ.has(t) ? 'ring' : 'dot');
    }
    dirty = true;
  }
  function camera_() {
    const z = o.orientation === 'w' ? 1 : -1; curOrient = o.orientation;
    camera.position.set(0, 10.5, 8.5 * z); controls.target.set(0, 0, .6 * z); controls.update(); labels();
  }
  function resize() { const w = host.clientWidth, h = host.clientHeight || w; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }
  const ro = new ResizeObserver(resize); ro.observe(host); resize();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(); let down = null;
  function pick(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera);
    let ob = ray.intersectObjects([...pieceG.children, ...boardG.children], true)[0]?.object;
    while (ob && !ob.userData.square) ob = ob.parent; return ob?.userData.square ?? null;
  }
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null; const sq = pick(e);
    if (!o.onMove || !sq) { selected = null; highlights(); return; }
    if (selected && o.targets(selected).includes(sq)) { const from = selected; selected = null; highlights(); o.onMove(from, sq); return; }
    selected = selected !== sq && o.selectable(sq) ? sq : null; highlights();
  });
  el.addEventListener('pointermove', (e) => {
    if (e.buttons) return; const sq = pick(e);
    el.style.cursor = sq && o.onMove && (o.selectable(sq) || (selected && o.targets(selected).includes(sq))) ? 'pointer' : 'grab';
  });

  function loop(t) {
    raf = requestAnimationFrame(loop);
    if (anim) {
      const k = Math.min(1, (t - anim.t0) / 320), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      anim.obj.position.lerpVectors(anim.from, anim.to, e); anim.obj.position.y = Math.sin(Math.PI * e) * .35;
      if (k >= 1) { anim.obj.position.copy(anim.to); anim = null; dirty = true; }
    }
    if (controls.update() || dirty || anim) { renderer.render(scene, camera); dirty = false; }
  }
  raf = requestAnimationFrame(loop);

  return {
    update(next) {
      const prevKey = JSON.stringify(o.board), animate = next.animate;
      o = { ...o, ...next };
      const changed = JSON.stringify(o.board) !== prevKey;
      if (o.pieceSet !== curSet) { buildBoard(); pieces(false); }
      else if (changed) pieces(animate);
      if (o.orientation !== curOrient) camera_();
      if (changed || !o.onMove) selected = null;
      highlights();
    },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); pmrem.dispose(); el.remove(); },
  };
}
