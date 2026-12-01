import * as THREE from 'three';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Color = 'w' | 'b';

type Theme = {
  piece: Record<Color, () => THREE.Material>;
  light: () => THREE.Material;
  dark: () => THREE.Material;
  frame: () => THREE.Material;
  label: string;
  background: string;
  envIntensity: number;
  minimal?: boolean;
  textured?: boolean;
};

// ---------- procedural textures ----------
function canvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!] as const;
}
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function woodTexture(base: string, grain: string) {
  const [c, x] = canvas(512);
  x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const px = rnd() * 512, w = 0.5 + rnd() * 2.5, amp = 2 + rnd() * 6, freq = 0.004 + rnd() * 0.01;
    x.strokeStyle = grain; x.globalAlpha = 0.08 + rnd() * 0.25; x.lineWidth = w;
    x.beginPath();
    for (let y = 0; y <= 512; y += 8) x.lineTo(px + Math.sin(y * freq + i) * amp, y);
    x.stroke();
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

function marbleTexture(base: string, vein: string, vein2: string) {
  const [c, x] = canvas(512);
  x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = vein2; x.globalAlpha = rnd() * 0.06;
    x.beginPath(); x.arc(rnd() * 512, rnd() * 512, 4 + rnd() * 30, 0, 7); x.fill();
  }
  x.filter = 'blur(1px)';
  for (let i = 0; i < 18; i++) {
    x.strokeStyle = i % 3 ? vein : vein2; x.globalAlpha = 0.25 + rnd() * 0.5; x.lineWidth = 0.6 + rnd() * 2.2;
    let px = rnd() * 512, py = rnd() * 512;
    x.beginPath(); x.moveTo(px, py);
    for (let s = 0; s < 14; s++) { px += (rnd() - 0.3) * 70; py += (rnd() - 0.5) * 70; x.lineTo(px, py); }
    x.stroke();
  }
  x.filter = 'none'; x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

const std = (o: THREE.MeshStandardMaterialParameters) => () => new THREE.MeshStandardMaterial(o);
const phys = (o: THREE.MeshPhysicalMaterialParameters) => () => new THREE.MeshPhysicalMaterial(o);

export function makeTheme(id: string): Theme {
  seed = 7;
  switch (id) {
    case 'wood': {
      const maple = woodTexture('#d9b27a', '#8a5a2b'), walnut = woodTexture('#5b3920', '#24140a');
      const mapleB = woodTexture('#e2c08f', '#9a6a3a'), walnutB = woodTexture('#6b4425', '#2a170b');
      return {
        piece: { w: phys({ map: maple, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 }), b: phys({ map: walnut, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 }) },
        light: phys({ map: mapleB, roughness: 0.5, clearcoat: 0.35 }), dark: phys({ map: walnutB, roughness: 0.5, clearcoat: 0.35 }),
        frame: std({ map: woodTexture('#3d2413', '#150a04'), roughness: 0.5 }), label: '#e6cfa6', background: '#1a120c', envIntensity: 0.6, textured: true,
      };
    }
    case 'marble': {
      return {
        piece: {
          w: phys({ map: marbleTexture('#f1efe9', '#9a9a98', '#c9c6c0'), roughness: 0.18, clearcoat: 0.8 }),
          b: phys({ map: marbleTexture('#173b2c', '#6fa58b', '#0b2017'), roughness: 0.18, clearcoat: 0.8 }),
        },
        light: phys({ map: marbleTexture('#ebe8e1', '#8f8d88', '#cfcac2'), roughness: 0.15, clearcoat: 0.9 }),
        dark: phys({ map: marbleTexture('#1e4434', '#78ad93', '#0e2a1e'), roughness: 0.15, clearcoat: 0.9 }),
        frame: phys({ map: marbleTexture('#2a2a2a', '#777', '#111'), roughness: 0.2, clearcoat: 0.8 }), label: '#d9d4c8', background: '#121514', envIntensity: 0.8, textured: true,
      };
    }
    case 'glass':
      return {
        piece: {
          w: phys({ color: '#ffffff', transmission: 1, thickness: 0.6, roughness: 0.04, ior: 1.5, metalness: 0, attenuationColor: new THREE.Color('#e8f4ff'), attenuationDistance: 2 }),
          b: phys({ color: '#5a6470', transmission: 0.95, thickness: 0.6, roughness: 0.06, ior: 1.5, attenuationColor: new THREE.Color('#2a3038'), attenuationDistance: 0.6 }),
        },
        light: phys({ color: '#c8d2dc', metalness: 0.4, roughness: 0.08, clearcoat: 1 }),
        dark: phys({ color: '#1c2229', metalness: 0.5, roughness: 0.08, clearcoat: 1 }),
        frame: phys({ color: '#0e1216', metalness: 0.7, roughness: 0.15, clearcoat: 1 }), label: '#b9c6d3', background: '#0b0e12', envIntensity: 1.2,
      };
    case 'metal':
      return {
        piece: {
          w: std({ color: '#d4d7db', metalness: 1, roughness: 0.18 }),
          b: std({ color: '#d4a83a', metalness: 1, roughness: 0.22 }),
        },
        light: std({ color: '#8b8b88', metalness: 0.6, roughness: 0.35 }),
        dark: std({ color: '#262625', metalness: 0.6, roughness: 0.35 }),
        frame: std({ color: '#141414', metalness: 0.8, roughness: 0.3 }), label: '#c9b27a', background: '#0e0e0d', envIntensity: 1.3,
      };
    case 'minimal':
      return {
        piece: { w: std({ color: '#f4f2ec', roughness: 0.85 }), b: std({ color: '#2e2e2e', roughness: 0.85 }) },
        light: std({ color: '#e2ddd0', roughness: 0.95 }), dark: std({ color: '#7d8c80', roughness: 0.95 }),
        frame: std({ color: '#3a3a38', roughness: 0.9 }), label: '#e2ddd0', background: '#1b1c1b', envIntensity: 0.5, minimal: true,
      };
    default: // staunton
      return {
        piece: {
          w: phys({ color: '#efe4cc', roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.2 }),
          b: phys({ color: '#1c1916', roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
        },
        light: std({ color: '#e9d4a8', roughness: 0.55 }), dark: std({ color: '#8b5a34', roughness: 0.55 }),
        frame: std({ color: '#3b2414', roughness: 0.5 }), label: '#e9d4a8', background: '#16130f', envIntensity: 0.7,
      };
  }
}

// ---------- geometry ----------
type P = [number, number];
function arc(cx: number, cy: number, r: number, a0: number, a1: number, n = 10): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; out.push([Math.max(0, cx + r * Math.cos(a)), cy + r * Math.sin(a)]); }
  return out;
}
const lathe = (pts: P[], segs = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), segs);

const BASE: P[] = [[0, 0], [0.36, 0], [0.37, 0.03], [0.37, 0.07], [0.33, 0.1], [0.34, 0.13], [0.28, 0.16]];

function stauntonParts(t: PieceType): THREE.BufferGeometry[] {
  switch (t) {
    case 'p': return [lathe([...BASE, [0.2, 0.2], [0.14, 0.32], [0.11, 0.42], [0.18, 0.45], [0.18, 0.48], [0.11, 0.5], ...arc(0, 0.62, 0.15, -Math.PI / 2 + 0.6, Math.PI / 2)])];
    case 'r': {
      const body = lathe([...BASE, [0.24, 0.2], [0.21, 0.32], [0.2, 0.6], [0.25, 0.63], [0.27, 0.66], [0.27, 0.8], [0.19, 0.8], [0.19, 0.74], [0, 0.74]]);
      const merlons = Array.from({ length: 6 }, (_, i) => {
        const m = new THREE.BoxGeometry(0.08, 0.08, 0.1);
        m.translate(0, 0.84, 0.23); m.rotateY((i * Math.PI) / 3);
        return m;
      });
      return [body, ...merlons];
    }
    case 'b': return [
      lathe([...BASE, [0.2, 0.22], [0.13, 0.45], [0.11, 0.6], [0.19, 0.63], [0.19, 0.66], [0.12, 0.68], [0.12, 0.7],
        [0.15, 0.74], [0.17, 0.8], [0.16, 0.88], [0.12, 0.96], [0.05, 1.01], [0.04, 1.02], ...arc(0, 1.06, 0.045, -Math.PI / 2, Math.PI / 2, 6)]),
    ];
    case 'q': return [
      lathe([...BASE, [0.22, 0.22], [0.14, 0.5], [0.12, 0.72], [0.21, 0.76], [0.21, 0.8], [0.13, 0.82], [0.14, 0.86],
        [0.24, 1.02], [0.22, 1.05], [0.12, 1.06], ...arc(0, 1.08, 0.08, -0.2, Math.PI / 2, 6), [0, 1.16], ...arc(0, 1.2, 0.055, -Math.PI / 2, Math.PI / 2, 6)]),
      ...Array.from({ length: 9 }, (_, i) => {
        const s = new THREE.SphereGeometry(0.035, 10, 8);
        const a = (i / 9) * Math.PI * 2;
        s.translate(Math.cos(a) * 0.225, 1.06, Math.sin(a) * 0.225);
        return s;
      }),
    ];
    case 'k': {
      const body = lathe([...BASE, [0.23, 0.22], [0.15, 0.5], [0.13, 0.78], [0.22, 0.82], [0.22, 0.86], [0.14, 0.88], [0.15, 0.92],
        [0.22, 1.08], [0.2, 1.12], [0.08, 1.14], [0.07, 1.17], [0, 1.17]]);
      const v = new THREE.BoxGeometry(0.07, 0.24, 0.07); v.translate(0, 1.28, 0);
      const h = new THREE.BoxGeometry(0.2, 0.07, 0.07); h.translate(0, 1.3, 0);
      return [body, v, h];
    }
    case 'n': {
      const base = lathe([...BASE, [0.25, 0.2], [0.22, 0.26], [0, 0.26]]);
      const s = new THREE.Shape();
      s.moveTo(-0.2, 0); s.lineTo(0.2, 0); s.lineTo(0.12, 0.16);
      s.quadraticCurveTo(0.1, 0.28, 0.28, 0.36); s.lineTo(0.33, 0.44);
      s.quadraticCurveTo(0.3, 0.52, 0.15, 0.58); s.lineTo(0.09, 0.7); s.lineTo(0.02, 0.6);
      s.quadraticCurveTo(-0.22, 0.56, -0.24, 0.22); s.lineTo(-0.2, 0);
      const head = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 3, curveSegments: 10 });
      head.translate(0, 0.24, -0.11);
      return [base, head];
    }
  }
}

function minimalParts(t: PieceType): THREE.BufferGeometry[] {
  const cyl = (rt: number, rb: number, h: number, y = 0) => { const g = new THREE.CylinderGeometry(rt, rb, h, 40); g.translate(0, y + h / 2, 0); return g; };
  const sph = (r: number, y: number) => { const g = new THREE.SphereGeometry(r, 32, 16); g.translate(0, y, 0); return g; };
  switch (t) {
    case 'p': return [cyl(0.18, 0.3, 0.42), sph(0.16, 0.55)];
    case 'r': return [cyl(0.28, 0.3, 0.8)];
    case 'b': { const c = new THREE.ConeGeometry(0.3, 0.95, 40); c.translate(0, 0.475, 0); return [c, sph(0.07, 1.0)]; }
    case 'q': return [cyl(0.16, 0.32, 0.95), sph(0.2, 1.05)];
    case 'k': { const b = new THREE.BoxGeometry(0.22, 0.22, 0.22); b.rotateY(Math.PI / 4); b.translate(0, 1.18, 0); return [cyl(0.18, 0.32, 1.05), b]; }
    case 'n': { const h = new THREE.BoxGeometry(0.46, 0.3, 0.24); h.translate(0.1, 0.65, 0); h.rotateZ(0); return [cyl(0.2, 0.3, 0.55), h]; }
  }
}

const geoCache = new Map<string, THREE.BufferGeometry[]>();
export function pieceGeometries(t: PieceType, minimal: boolean) {
  const k = `${minimal ? 'm' : 's'}${t}`;
  if (!geoCache.has(k)) geoCache.set(k, minimal ? minimalParts(t) : stauntonParts(t));
  return geoCache.get(k)!;
}

export function buildPiece(t: PieceType, c: Color, mat: THREE.Material, minimal: boolean) {
  const g = new THREE.Group();
  for (const geo of pieceGeometries(t, minimal)) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  // knights face the opponent (shape faces +x; white looks toward -z), turned partly so the profile shows
  if (t === 'n') g.rotation.y = (c === 'w' ? Math.PI / 2 : -Math.PI / 2) - 0.75;
  return g;
}

export function labelTexture(text: string, color: string) {
  const [c, x] = canvas(64);
  x.fillStyle = color; x.font = '600 40px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
