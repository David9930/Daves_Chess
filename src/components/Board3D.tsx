'use client';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildPiece, labelTexture, makeTheme, type Color, type PieceType } from './pieces3d';

export type BoardProps = {
  board: ({ type: PieceType; color: Color } | null)[][]; // chess.js board(): [rank8..rank1][a..h]
  orientation: Color;
  pieceSet: string;
  lastMove?: { from: string; to: string } | null;
  checkSquare?: string | null;
  selectable?: (sq: string) => boolean;
  targets?: (sq: string) => string[];
  onMove?: (from: string, to: string) => void;
  animateKey?: string | number; // changes when a fresh move should be animated
};

const FILES = 'abcdefgh';
const pos = (sq: string) => new THREE.Vector3(FILES.indexOf(sq[0]) - 3.5, 0, 3.5 - (Number(sq[1]) - 1));
const squareName = (f: number, r: number) => FILES[f] + (r + 1);

type S = {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls;
  boardGroup: THREE.Group; pieceGroup: THREE.Group; hlGroup: THREE.Group; labelGroup: THREE.Group;
  dirty: boolean; theme: ReturnType<typeof makeTheme> | null; selected: string | null; anim: { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t0: number } | null;
  disposables: { dispose(): void }[]; hlDisposables: { dispose(): void }[];
};

function disposeAll(list: { dispose(): void }[]) { for (const d of list.splice(0)) d.dispose(); }

export default function Board3D(props: BoardProps) {
  const mount = useRef<HTMLDivElement>(null);
  const s = useRef<S | null>(null);
  const p = useRef(props);
  p.current = props;

  // ---- init once ----
  useEffect(() => {
    const el = mount.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false;
    controls.minDistance = 8; controls.maxDistance = 22;
    controls.minPolarAngle = 0.05; controls.maxPolarAngle = 1.2;
    controls.target.set(0, 0, 0);

    scene.add(new THREE.HemisphereLight('#fff6e8', '#20180f', 0.6));
    const sun = new THREE.DirectionalLight('#fff4e0', 1.7);
    sun.position.set(-5, 12, 6); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#cfe0ff', 0.5); fill.position.set(6, 6, -6); scene.add(fill);

    const boardGroup = new THREE.Group(), pieceGroup = new THREE.Group(), hlGroup = new THREE.Group(), labelGroup = new THREE.Group();
    scene.add(boardGroup, pieceGroup, hlGroup, labelGroup);

    s.current = { renderer, scene, camera, controls, boardGroup, pieceGroup, hlGroup, labelGroup, dirty: true, theme: null, selected: null, anim: null, disposables: [], hlDisposables: [] };

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight || w;
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); if (s.current) s.current.dirty = true;
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    // picking
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const pick = (e: PointerEvent): string | null => {
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([...pieceGroup.children, ...boardGroup.children], true)[0];
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o && !o.userData.square) o = o.parent;
      return o?.userData.square ?? null;
    };
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const st = s.current!, P = p.current, sq = pick(e);
      if (!P.onMove || !sq) { st.selected = null; drawHighlights(); return; }
      if (st.selected && P.targets?.(st.selected).includes(sq)) {
        const from = st.selected; st.selected = null; drawHighlights(); P.onMove(from, sq); return;
      }
      st.selected = st.selected !== sq && P.selectable?.(sq) ? sq : null;
      drawHighlights();
    };
    const onMoveHover = (e: PointerEvent) => {
      if (e.buttons) return;
      const sq = pick(e), P = p.current, st = s.current!;
      const clickable = !!sq && !!P.onMove && (P.selectable?.(sq) || (!!st.selected && !!P.targets?.(st.selected).includes(sq)));
      renderer.domElement.style.cursor = clickable ? 'pointer' : 'grab';
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    renderer.domElement.addEventListener('pointermove', onMoveHover);

    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const st = s.current!;
      if (st.anim) {
        const k = Math.min(1, (t - st.anim.t0) / 280), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        st.anim.obj.position.lerpVectors(st.anim.from, st.anim.to, e);
        st.anim.obj.position.y = Math.sin(Math.PI * e) * 0.35;
        if (k >= 1) { st.anim.obj.position.copy(st.anim.to); st.anim = null; st.dirty = true; }
      }
      const moved = controls.update();
      // render only when something changed (saves battery on idle boards)
      if (moved || st.dirty || st.anim) { renderer.render(scene, camera); st.dirty = false; }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      disposeAll(s.current!.disposables); disposeAll(s.current!.hlDisposables);
      envRT.dispose(); pmrem.dispose(); renderer.dispose();
      renderer.domElement.remove();
      s.current = null;
    };
  }, []);

  // ---- highlights (selection, targets, last move, check) ----
  function drawHighlights() {
    const st = s.current; if (!st) return;
    const P = p.current;
    st.hlGroup.clear(); disposeAll(st.hlDisposables); st.dirty = true;
    const add = (sq: string, color: string, opacity: number, kind: 'square' | 'dot' | 'ring' | 'glow' = 'square') => {
      let geo: THREE.BufferGeometry;
      if (kind === 'dot') geo = new THREE.CircleGeometry(0.15, 32);
      else if (kind === 'ring') geo = new THREE.RingGeometry(0.38, 0.47, 40);
      else if (kind === 'glow') geo = new THREE.CircleGeometry(0.48, 40);
      else geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
      st.hlDisposables.push(geo, mat);
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2; m.position.copy(pos(sq)); m.position.y = kind === 'square' ? 0.002 : 0.004;
      m.renderOrder = 2;
      st.hlGroup.add(m);
    };
    if (P.lastMove) { add(P.lastMove.from, '#f2d04a', 0.28); add(P.lastMove.to, '#f2d04a', 0.38); }
    if (P.checkSquare) add(P.checkSquare, '#ff2a1a', 0.55, 'glow');
    if (st.selected) {
      add(st.selected, '#4fc36b', 0.45);
      for (const t of P.targets?.(st.selected) ?? []) {
        const f = FILES.indexOf(t[0]), r = 8 - Number(t[1]);
        add(t, '#1f9e45', 0.6, P.board[r]?.[f] ? 'ring' : 'dot');
      }
    }
  }

  // ---- board + theme ----
  useEffect(() => {
    const st = s.current; if (!st) return;
    st.boardGroup.clear(); disposeAll(st.disposables);
    const theme = makeTheme(props.pieceSet);
    st.theme = theme;
    st.scene.background = new THREE.Color(theme.background);
    st.scene.environmentIntensity = theme.envIntensity;
    const light = theme.light(), dark = theme.dark(), frame = theme.frame();
    st.disposables.push(light, dark, frame);
    const sqGeo = new THREE.BoxGeometry(1, 0.2, 1);
    st.disposables.push(sqGeo);
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
      let mat = (f + r) % 2 === 0 ? dark : light;
      if (theme.textured && 'map' in mat && (mat as THREE.MeshStandardMaterial).map) {
        const m2 = (mat as THREE.MeshStandardMaterial).clone();
        const tex = m2.map!.clone();
        tex.offset.set(((f * 37 + r * 11) % 8) / 8, ((f * 13 + r * 29) % 8) / 8);
        tex.repeat.set(0.35, 0.35); tex.rotation = (f + r) % 2 ? 0 : Math.PI / 2; tex.needsUpdate = true;
        m2.map = tex; mat = m2; st.disposables.push(m2, tex);
      }
      const m = new THREE.Mesh(sqGeo, mat);
      m.position.set(f - 3.5, -0.1, 3.5 - r); m.receiveShadow = true;
      m.userData.square = squareName(f, r);
      st.boardGroup.add(m);
    }
    const frameGeo = new THREE.BoxGeometry(9.2, 0.4, 9.2);
    st.disposables.push(frameGeo);
    const fm = new THREE.Mesh(frameGeo, frame);
    fm.position.y = -0.22; fm.receiveShadow = true;
    st.boardGroup.add(fm);
    const tableGeo = new THREE.CircleGeometry(30, 64), tableMat = new THREE.ShadowMaterial({ opacity: 0.35 });
    st.disposables.push(tableGeo, tableMat);
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.rotation.x = -Math.PI / 2; table.position.y = -0.42; table.receiveShadow = true;
    st.boardGroup.add(table);
    syncPieces(false);
    drawLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pieceSet]);

  function drawLabels() {
    const st = s.current; if (!st?.theme) return;
    const flip = p.current.orientation === 'b';
    st.labelGroup.children.forEach((c) => { const m = c as THREE.Mesh; (m.material as THREE.MeshBasicMaterial).map?.dispose(); (m.material as THREE.Material).dispose(); });
    st.labelGroup.clear(); st.dirty = true;
    const geo = new THREE.PlaneGeometry(0.34, 0.34);
    const put = (text: string, x: number, z: number) => {
      const mat = new THREE.MeshBasicMaterial({ map: labelTexture(text, st.theme!.label), transparent: true, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2; if (flip) m.rotation.z = Math.PI;
      m.position.set(x, 0.0, z);
      st.labelGroup.add(m);
    };
    const edge = 4.3;
    for (let i = 0; i < 8; i++) {
      put(FILES[i], i - 3.5, flip ? -edge : edge);
      put(String(i + 1), flip ? edge : -edge, 3.5 - i);
    }
  }

  // ---- pieces ----
  function syncPieces(animate: boolean) {
    const st = s.current; if (!st?.theme) return;
    const P = p.current;
    const mats = st.theme.piece;
    if (!st.disposables.includes((st as any)._pw)) {
      (st as any)._pw = mats.w(); (st as any)._pb = mats.b();
      st.disposables.push((st as any)._pw, (st as any)._pb);
    }
    const mw = (st as any)._pw as THREE.Material, mb = (st as any)._pb as THREE.Material;
    st.pieceGroup.clear(); st.anim = null; st.dirty = true;
    P.board.forEach((row, ri) => row.forEach((pc, f) => {
      if (!pc) return;
      const sq = squareName(f, 7 - ri);
      const g = buildPiece(pc.type, pc.color, pc.color === 'w' ? mw : mb, !!st.theme!.minimal);
      g.position.copy(pos(sq));
      g.userData.square = sq;
      st.pieceGroup.add(g);
      if (animate && P.lastMove?.to === sq) st.anim = { obj: g, from: pos(P.lastMove.from), to: pos(sq), t0: performance.now() };
    }));
    const a = st.anim as S["anim"];
    if (a) a.obj.position.copy(a.from);
  }

  const boardKey = props.board.map((r) => r.map((c) => (c ? c.color + c.type : '.')).join('')).join('/');
  const prevAnimKey = useRef(props.animateKey);
  useEffect(() => {
    const animate = prevAnimKey.current !== props.animateKey;
    prevAnimKey.current = props.animateKey;
    if (s.current) s.current.selected = null;
    syncPieces(animate);
    drawHighlights();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKey, props.animateKey]);

  useEffect(() => { drawHighlights(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [props.lastMove?.from, props.lastMove?.to, props.checkSquare]);

  useEffect(() => {
    const st = s.current; if (!st) return;
    const z = props.orientation === 'w' ? 1 : -1;
    st.camera.position.set(0, 10.5, 8.5 * z);
    st.controls.target.set(0, 0, 0.6 * z);
    st.controls.update(); st.dirty = true;
    drawLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.orientation, props.pieceSet]);

  return <div ref={mount} style={{ width: '100%', height: '100%' }} />;
}
