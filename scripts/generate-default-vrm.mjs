#!/usr/bin/env node
/**
 * Procedurally generates the default VRM 1.0 starter avatar:
 * a Stylized Cyberpunk/Broadcast Bot-Mascot bust (ADR-06).
 *
 * Output: public/models/default.vrm (valid GLB v2, 4-byte aligned chunks).
 * - 17 humanoid bones (15 required by the Fake Visual spec + VRM 1.0 required feet)
 *   plus optional leftEye/rightEye nodes.
 * - Morph-target driven preset expressions:
 *   aa, ih, ou, ee, oh, blink, blinkLeft, blinkRight, happy, angry, sad, surprised,
 *   lookUp, lookDown, lookLeft, lookRight.
 * - lookAt type "expression" (glowing LED pupils slide across the visor).
 *
 * Zero external dependencies. Deterministic output.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_FILE = resolve(ROOT, 'public', 'models', 'default.vrm');
const { PI, sin, cos, sqrt, max } = Math;

// ---------------------------------------------------------------------------
// Vector / quaternion helpers
// ---------------------------------------------------------------------------
const norm3 = (x, y, z) => {
  const l = sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
};
const quatAxisAngle = (ax, ay, az, angle) => {
  const [x, y, z] = norm3(ax, ay, az);
  const s = sin(angle / 2);
  return [x * s, y * s, z * s, cos(angle / 2)];
};
/** Quaternion rotating +Y onto direction d. */
const quatFromYTo = (dx, dy, dz) => {
  const [x, y, z] = norm3(dx, dy, dz);
  const dot = y; // (0,1,0)·d
  if (dot > 0.99999) return [0, 0, 0, 1];
  if (dot < -0.99999) return [1, 0, 0, 0];
  // axis = Y × d = (z, 0, -x)
  return quatAxisAngle(z, 0, -x, Math.acos(dot));
};

// ---------------------------------------------------------------------------
// Geometry builders (CCW outward winding, analytic normals)
// ---------------------------------------------------------------------------
function gridIndices(rows, cols, idx, offset = 0) {
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = offset + i * (cols + 1) + j;
      const b = a + 1;
      const c = a + (cols + 1);
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
}

function ellipsoid({ rx, ry, rz, cx = 0, cy = 0, cz = 0, w = 32, h = 20, t0 = 0, t1 = PI, p0 = -PI, p1 = PI }) {
  const pos = [];
  const nrm = [];
  const idx = [];
  for (let i = 0; i <= h; i++) {
    const t = t0 + ((t1 - t0) * i) / h;
    for (let j = 0; j <= w; j++) {
      const p = p0 + ((p1 - p0) * j) / w;
      const x = rx * sin(t) * sin(p);
      const y = ry * cos(t);
      const z = rz * sin(t) * cos(p);
      pos.push(cx + x, cy + y, cz + z);
      nrm.push(...norm3(x / (rx * rx), y / (ry * ry), z / (rz * rz)));
    }
  }
  gridIndices(h, w, idx);
  return { pos, nrm, idx };
}

function cylinder({ rTop, rBot, height, seg = 28, capTop = true, capBot = true }) {
  const pos = [];
  const nrm = [];
  const idx = [];
  const hh = height / 2;
  const slope = (rBot - rTop) / height;
  for (let i = 0; i <= 1; i++) {
    const r = i === 0 ? rTop : rBot;
    const y = i === 0 ? hh : -hh;
    for (let j = 0; j <= seg; j++) {
      const p = (2 * PI * j) / seg;
      pos.push(r * sin(p), y, r * cos(p));
      nrm.push(...norm3(sin(p), slope, cos(p)));
    }
  }
  gridIndices(1, seg, idx);
  const addCap = (y, r, up) => {
    const c = pos.length / 3;
    pos.push(0, y, 0);
    nrm.push(0, up ? 1 : -1, 0);
    const start = pos.length / 3;
    for (let j = 0; j <= seg; j++) {
      const p = (2 * PI * j) / seg;
      pos.push(r * sin(p), y, r * cos(p));
      nrm.push(0, up ? 1 : -1, 0);
    }
    for (let j = 0; j < seg; j++) {
      if (up) idx.push(c, start + j, start + j + 1);
      else idx.push(c, start + j + 1, start + j);
    }
  };
  if (capTop) addCap(hh, rTop, true);
  if (capBot) addCap(-hh, rBot, false);
  return { pos, nrm, idx };
}

/** Torus ring lying in the XY plane (around the Z axis). */
function torus({ R, r, uSeg = 48, vSeg = 12, u0 = 0, u1 = 2 * PI }) {
  const pos = [];
  const nrm = [];
  const idx = [];
  for (let i = 0; i <= uSeg; i++) {
    const u = u0 + ((u1 - u0) * i) / uSeg;
    for (let j = 0; j <= vSeg; j++) {
      const v = (2 * PI * j) / vSeg;
      pos.push((R + r * cos(v)) * cos(u), (R + r * cos(v)) * sin(u), r * sin(v));
      nrm.push(cos(v) * cos(u), cos(v) * sin(u), sin(v));
    }
  }
  gridIndices(uSeg, vSeg, idx);
  return { pos, nrm, idx };
}

// ---------------------------------------------------------------------------
// Visor-projected morphable LED discs (eyes + mouth)
// ---------------------------------------------------------------------------
// All coordinates below are in HEAD-BONE space.
const HEAD_CENTER = [0, 0.09, 0];
const HELMET_R = [0.125, 0.135, 0.125];
const VISOR_C = [0, 0.08, 0.018];
const VISOR_R = [0.112, 0.092, 0.118];
const LED_EPS = 0.0026;

function visorSurface(x, y) {
  const u = x / VISOR_R[0];
  const v = (y - VISOR_C[1]) / VISOR_R[1];
  const k = max(0, 1 - u * u - v * v);
  const z = VISOR_C[2] + VISOR_R[2] * sqrt(k);
  const n = norm3(x / VISOR_R[0] ** 2, (y - VISOR_C[1]) / VISOR_R[1] ** 2, (z - VISOR_C[2]) / VISOR_R[2] ** 2);
  return { z: z + LED_EPS, n };
}

/**
 * Builds a polar-grid disc projected onto the visor.
 * shapeFns: { base: (u,v)=>[x,y] (head space), [morphName]: (u,v)=>[x,y] }
 * origin: node translation (head space), so vertices are emitted node-local.
 */
function ledDisc({ shapes, origin, rings = 4, seg = 32 }) {
  const uv = [[0, 0]];
  for (let k = 1; k <= rings; k++) {
    for (let j = 0; j < seg; j++) {
      const a = (2 * PI * j) / seg;
      uv.push([(k / rings) * cos(a), (k / rings) * sin(a)]);
    }
  }
  const project = (fn) => {
    const out = [];
    const nrm = [];
    for (const [u, v] of uv) {
      const [x, y] = fn(u, v);
      const { z, n } = visorSurface(x, y);
      out.push(x - origin[0], y - origin[1], z - origin[2]);
      nrm.push(...n);
    }
    return { out, nrm };
  };
  const base = project(shapes.base);
  const idx = [];
  const ringStart = (k) => 1 + (k - 1) * seg;
  for (let j = 0; j < seg; j++) idx.push(0, ringStart(1) + j, ringStart(1) + ((j + 1) % seg));
  for (let k = 1; k < rings; k++) {
    for (let j = 0; j < seg; j++) {
      const a = ringStart(k) + j;
      const b = ringStart(k) + ((j + 1) % seg);
      const c = ringStart(k + 1) + j;
      const d = ringStart(k + 1) + ((j + 1) % seg);
      idx.push(a, c, d, a, d, b);
    }
  }
  const morphs = [];
  for (const [name, fn] of Object.entries(shapes)) {
    if (name === 'base') continue;
    const t = project(fn).out;
    morphs.push({ name, delta: t.map((val, i) => val - base.out[i]) });
  }
  return { pos: base.out, nrm: base.nrm, idx, morphs };
}

// ---------------------------------------------------------------------------
// GLB / glTF builder
// ---------------------------------------------------------------------------
class GltfBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'Fake Visual Studio generate-default-vrm.mjs' },
      scene: 0,
      scenes: [{ name: 'BotMascotScene', nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      accessors: [],
      bufferViews: [],
      buffers: [{ byteLength: 0 }],
    };
    this.parts = [];
    this.byteLength = 0;
  }

  addBufferView(typed, target) {
    const pad = (4 - (this.byteLength % 4)) % 4;
    if (pad) {
      this.parts.push(new Uint8Array(pad));
      this.byteLength += pad;
    }
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    this.parts.push(bytes);
    const view = { buffer: 0, byteOffset: this.byteLength, byteLength: bytes.byteLength };
    if (target) view.target = target;
    this.byteLength += bytes.byteLength;
    this.json.bufferViews.push(view);
    return this.json.bufferViews.length - 1;
  }

  addVec3(values) {
    const arr = new Float32Array(values);
    const min = [Infinity, Infinity, Infinity];
    const mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], arr[i + c]);
        mx[c] = Math.max(mx[c], arr[i + c]);
      }
    }
    const bufferView = this.addBufferView(arr, 34962);
    this.json.accessors.push({ bufferView, componentType: 5126, count: arr.length / 3, type: 'VEC3', min, max: mx });
    return this.json.accessors.length - 1;
  }

  addIndices(values) {
    const arr = new Uint16Array(values);
    const bufferView = this.addBufferView(arr, 34963);
    this.json.accessors.push({ bufferView, componentType: 5123, count: arr.length, type: 'SCALAR' });
    return this.json.accessors.length - 1;
  }

  addMaterial(mat) {
    this.json.materials.push(mat);
    return this.json.materials.length - 1;
  }

  addNode(node, parent) {
    this.json.nodes.push(node);
    const index = this.json.nodes.length - 1;
    if (parent === undefined || parent === null) {
      this.json.scenes[0].nodes.push(index);
    } else {
      const p = this.json.nodes[parent];
      (p.children ??= []).push(index);
    }
    return index;
  }

  addMesh({ name, geom, material, parent, translation, rotation }) {
    const primitive = {
      attributes: { POSITION: this.addVec3(geom.pos), NORMAL: this.addVec3(geom.nrm) },
      indices: this.addIndices(geom.idx),
      material,
      mode: 4,
    };
    const mesh = { name, primitives: [primitive] };
    const morphIndex = {};
    if (geom.morphs?.length) {
      primitive.targets = geom.morphs.map((m) => ({ POSITION: this.addVec3(m.delta) }));
      mesh.weights = geom.morphs.map(() => 0);
      mesh.extras = { targetNames: geom.morphs.map((m) => m.name) };
      geom.morphs.forEach((m, i) => (morphIndex[m.name] = i));
    }
    this.json.meshes.push(mesh);
    const node = { name, mesh: this.json.meshes.length - 1 };
    if (translation) node.translation = translation;
    if (rotation) node.rotation = rotation;
    const nodeIndex = this.addNode(node, parent);
    return { node: nodeIndex, morphIndex };
  }

  toGlb() {
    this.json.buffers[0].byteLength = this.byteLength;
    const enc = new TextEncoder();
    let jsonBytes = enc.encode(JSON.stringify(this.json));
    const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
    if (jsonPad) {
      const padded = new Uint8Array(jsonBytes.length + jsonPad).fill(0x20);
      padded.set(jsonBytes);
      jsonBytes = padded;
    }
    const binLen = this.byteLength + ((4 - (this.byteLength % 4)) % 4);
    const bin = new Uint8Array(binLen);
    let o = 0;
    for (const p of this.parts) {
      bin.set(p, o);
      o += p.byteLength;
    }
    const total = 12 + 8 + jsonBytes.length + 8 + bin.length;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.length, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    out.set(jsonBytes, 20);
    const binHeader = 20 + jsonBytes.length;
    dv.setUint32(binHeader, bin.length, true);
    dv.setUint32(binHeader + 4, 0x004e4942, true); // 'BIN\0'
    out.set(bin, binHeader + 8);
    return out;
  }
}

// ---------------------------------------------------------------------------
// Build the Bot-Mascot
// ---------------------------------------------------------------------------
const g = new GltfBuilder();
const pbr = (name, color, metallic, roughness, extra = {}) =>
  g.addMaterial({
    name,
    doubleSided: false,
    pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: metallic, roughnessFactor: roughness },
    ...extra,
  });
const glow = (name, rgb, strength) =>
  pbr(name, rgb, 0, 0.4, {
    emissiveFactor: rgb,
    extensions: { KHR_materials_emissive_strength: { emissiveStrength: strength } },
  });

const M = {
  helmet: pbr('HelmetMetal', [0.08, 0.1, 0.15], 0.85, 0.32),
  visor: pbr('VisorGlass', [0.012, 0.016, 0.028], 0.25, 0.08),
  panel: pbr('TorsoPanel', [0.13, 0.16, 0.24], 0.6, 0.4),
  rubber: pbr('DarkRubber', [0.045, 0.055, 0.08], 0.1, 0.72),
  eyeGlow: glow('EyeGlowCyan', [0.133, 0.827, 0.933], 2.4),
  mouthGlow: glow('MouthGlowCyan', [0.4, 0.91, 0.976], 2.2),
  accent: glow('AccentIndigo', [0.388, 0.4, 0.945], 2.0),
  live: glow('LiveRose', [0.957, 0.247, 0.369], 2.2),
};

// --- Humanoid skeleton (T-pose, identity rotations, VRM 1.0 faces +Z) ---
const bones = {};
const bone = (name, parent, t) => (bones[name] = g.addNode({ name: `J_${name}`, translation: t }, parent));
const root = g.addNode({ name: 'BotMascot' });
bone('hips', root, [0, 0.95, 0]);
bone('spine', bones.hips, [0, 0.1, 0]);
bone('chest', bones.spine, [0, 0.17, 0]);
bone('neck', bones.chest, [0, 0.18, 0]);
bone('head', bones.neck, [0, 0.1, 0]);
for (const [side, s] of [['left', 1], ['right', -1]]) {
  bone(`${side}UpperArm`, bones.chest, [0.2 * s, 0.14, 0]);
  bone(`${side}LowerArm`, bones[`${side}UpperArm`], [0.26 * s, 0, 0]);
  bone(`${side}Hand`, bones[`${side}LowerArm`], [0.24 * s, 0, 0]);
  bone(`${side}UpperLeg`, bones.hips, [0.09 * s, -0.05, 0]);
  bone(`${side}LowerLeg`, bones[`${side}UpperLeg`], [0, -0.42, 0]);
  bone(`${side}Foot`, bones[`${side}LowerLeg`], [0, -0.4, 0.02]);
}
const EYE_POS = { left: [0.042, 0.095, 0.12], right: [-0.042, 0.095, 0.12] };
bone('leftEye', bones.head, EYE_POS.left);
bone('rightEye', bones.head, EYE_POS.right);

// --- Torso ---
g.addMesh({ name: 'Abdomen', geom: ellipsoid({ rx: 0.15, ry: 0.12, rz: 0.1, cy: 0.04 }), material: M.rubber, parent: bones.spine });
g.addMesh({ name: 'TorsoShell', geom: ellipsoid({ rx: 0.2, ry: 0.15, rz: 0.12, cy: 0.06 }), material: M.panel, parent: bones.chest });
for (const s of [1, -1]) {
  g.addMesh({ name: s > 0 ? 'ShoulderL' : 'ShoulderR', geom: ellipsoid({ rx: 0.075, ry: 0.065, rz: 0.075, w: 24, h: 16 }), material: M.helmet, parent: bones.chest, translation: [0.19 * s, 0.12, 0] });
}
g.addMesh({ name: 'ChestEmblem', geom: cylinder({ rTop: 0.028, rBot: 0.028, height: 0.006 }), material: M.accent, parent: bones.chest, translation: [0, 0.09, 0.119], rotation: quatAxisAngle(1, 0, 0, PI / 2) });
g.addMesh({ name: 'OnAirDot', geom: ellipsoid({ rx: 0.008, ry: 0.008, rz: 0.004, w: 12, h: 8 }), material: M.live, parent: bones.chest, translation: [0.1, 0.12, 0.098] });

// --- Neck + glowing collar ---
g.addMesh({ name: 'Neck', geom: cylinder({ rTop: 0.042, rBot: 0.05, height: 0.12 }), material: M.rubber, parent: bones.neck, translation: [0, 0.06, 0] });
g.addMesh({ name: 'Collar', geom: torus({ R: 0.062, r: 0.008 }), material: M.accent, parent: bones.neck, translation: [0, 0.01, 0], rotation: quatAxisAngle(1, 0, 0, PI / 2) });

// --- Head: helmet shell + visor ---
g.addMesh({ name: 'Helmet', geom: ellipsoid({ rx: HELMET_R[0], ry: HELMET_R[1], rz: HELMET_R[2], cx: HEAD_CENTER[0], cy: HEAD_CENTER[1], cz: HEAD_CENTER[2], w: 40, h: 28 }), material: M.helmet, parent: bones.head });
g.addMesh({
  name: 'Visor',
  geom: ellipsoid({ rx: VISOR_R[0], ry: VISOR_R[1], rz: VISOR_R[2], cx: VISOR_C[0], cy: VISOR_C[1], cz: VISOR_C[2], w: 36, h: 24, t0: (20 * PI) / 180, t1: (160 * PI) / 180, p0: (-75 * PI) / 180, p1: (75 * PI) / 180 }),
  material: M.visor,
  parent: bones.head,
});

// --- Headset: band, ear cups with glowing rings, mic boom ---
g.addMesh({ name: 'HeadsetBand', geom: torus({ R: 0.139, r: 0.01, uSeg: 40, u0: 0.1 * PI, u1: 0.9 * PI }), material: M.rubber, parent: bones.head, translation: [...HEAD_CENTER] });
for (const s of [1, -1]) {
  const sideRot = quatAxisAngle(0, 0, 1, (-s * PI) / 2);
  g.addMesh({ name: s > 0 ? 'EarCupL' : 'EarCupR', geom: cylinder({ rTop: 0.04, rBot: 0.046, height: 0.032 }), material: M.rubber, parent: bones.head, translation: [0.131 * s, 0.085, 0], rotation: sideRot });
  g.addMesh({ name: s > 0 ? 'EarRingL' : 'EarRingR', geom: torus({ R: 0.03, r: 0.0045, uSeg: 32, vSeg: 8 }), material: M.accent, parent: bones.head, translation: [0.149 * s, 0.085, 0], rotation: quatAxisAngle(0, 1, 0, PI / 2) });
}
{
  const a = [-0.135, 0.07, 0.03];
  const b = [-0.052, 0.035, 0.138];
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = sqrt(d[0] ** 2 + d[1] ** 2 + d[2] ** 2);
  g.addMesh({ name: 'MicBoom', geom: cylinder({ rTop: 0.005, rBot: 0.005, height: len, seg: 12 }), material: M.rubber, parent: bones.head, translation: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rotation: quatFromYTo(...d) });
  g.addMesh({ name: 'MicCapsule', geom: ellipsoid({ rx: 0.013, ry: 0.013, rz: 0.016, w: 16, h: 12 }), material: M.rubber, parent: bones.head, translation: b });
  g.addMesh({ name: 'MicLed', geom: ellipsoid({ rx: 0.004, ry: 0.004, rz: 0.004, w: 10, h: 6 }), material: M.live, parent: bones.head, translation: [b[0] + 0.006, b[1] + 0.01, b[2] + 0.008] });
}

// --- Antenna ---
g.addMesh({ name: 'Antenna', geom: cylinder({ rTop: 0.005, rBot: 0.008, height: 0.055, seg: 12 }), material: M.helmet, parent: bones.head, translation: [0, 0.24, -0.04] });
g.addMesh({ name: 'AntennaTip', geom: ellipsoid({ rx: 0.014, ry: 0.014, rz: 0.014, w: 16, h: 12 }), material: M.accent, parent: bones.head, translation: [0, 0.272, -0.04] });

// --- LED eyes (children of eye bones) ---
const eyeShapes = (side) => {
  const s = side === 'left' ? 1 : -1;
  const [ex, ey] = EYE_POS[side];
  const at = (fn) => (u, v) => {
    const [x, y] = fn(u, v);
    return [ex + x, ey + y];
  };
  return {
    base: at((u, v) => [u * 0.021, v * 0.025]),
    blink: at((u, v) => [u * 0.023, v * 0.0025 - 0.006]),
    happy: at((u, v) => [u * 0.022, v * 0.006 + 0.006 - 0.014 * u * u]),
    angry: at((u, v) => [u * 0.021, v * 0.016 + 0.008 * u * s - 0.002]),
    sad: at((u, v) => [u * 0.021, v * 0.018 - 0.008 * u * s - 0.002]),
    surprised: at((u, v) => [u * 0.026, v * 0.031]),
    lookLeft: at((u, v) => [u * 0.021 + 0.011, v * 0.025]),
    lookRight: at((u, v) => [u * 0.021 - 0.011, v * 0.025]),
    lookUp: at((u, v) => [u * 0.021, v * 0.025 + 0.01]),
    lookDown: at((u, v) => [u * 0.021, v * 0.025 - 0.01]),
  };
};
const eyes = {};
for (const side of ['left', 'right']) {
  eyes[side] = g.addMesh({
    name: side === 'left' ? 'EyeLedL' : 'EyeLedR',
    geom: ledDisc({ shapes: eyeShapes(side), origin: EYE_POS[side], rings: 4, seg: 32 }),
    material: M.eyeGlow,
    parent: bones[`${side}Eye`],
  });
}

// --- LED mouth ---
const MOUTH = [0, 0.045];
const mouthAt = (fn) => (u, v) => {
  const [x, y] = fn(u, v);
  return [MOUTH[0] + x, MOUTH[1] + y];
};
const mouth = g.addMesh({
  name: 'MouthLed',
  geom: ledDisc({
    origin: [0, 0, 0],
    rings: 5,
    seg: 40,
    shapes: {
      base: mouthAt((u, v) => [u * 0.034, v * 0.0055]),
      aa: mouthAt((u, v) => [u * 0.028, v * 0.026 - 0.004]),
      ih: mouthAt((u, v) => [u * 0.04, v * 0.01]),
      ou: mouthAt((u, v) => [u * 0.015, v * 0.016]),
      ee: mouthAt((u, v) => [u * 0.043, v * 0.012 + 0.006 * u * u]),
      oh: mouthAt((u, v) => [u * 0.022, v * 0.022 - 0.002]),
      happy: mouthAt((u, v) => [u * 0.038, v * 0.007 + 0.014 * u * u - 0.004]),
      angry: mouthAt((u, v) => [u * 0.03, v * 0.005 - 0.008 * u * u + 0.002]),
      sad: mouthAt((u, v) => [u * 0.03, v * 0.006 - 0.014 * u * u + 0.004]),
      surprised: mouthAt((u, v) => [u * 0.018, v * 0.022 - 0.003]),
    },
  }),
  material: M.mouthGlow,
  parent: bones.head,
});

// ---------------------------------------------------------------------------
// VRMC_vrm 1.0 extension
// ---------------------------------------------------------------------------
const bind = (part, morph, weight = 1) => ({ node: part.node, index: part.morphIndex[morph], weight });
const expr = (binds) => ({ isBinary: false, morphTargetBinds: binds, overrideBlink: 'none', overrideLookAt: 'none', overrideMouth: 'none' });
const bothEyes = (m) => [bind(eyes.left, m), bind(eyes.right, m)];

const humanBones = {};
for (const name of Object.keys(bones)) humanBones[name] = { node: bones[name] };

g.json.extensionsUsed = ['VRMC_vrm', 'KHR_materials_emissive_strength'];
g.json.extensions = {
  VRMC_vrm: {
    specVersion: '1.0',
    meta: {
      name: 'Fake Visual Bot-Mascot',
      version: '1.0.0',
      authors: ['Fake Visual Studio'],
      copyrightInformation: 'Procedurally generated by Fake Visual Studio (GPL-3.0 project asset).',
      licenseUrl: 'https://vrm.dev/licenses/1.0/',
      avatarPermission: 'everyone',
      allowExcessivelyViolentUsage: false,
      allowExcessivelySexualUsage: false,
      commercialUsage: 'corporation',
      allowPoliticalOrReligiousUsage: true,
      allowAntisocialOrHateUsage: false,
      creditNotation: 'unnecessary',
      allowRedistribution: true,
      modification: 'allowModificationRedistribution',
    },
    humanoid: { humanBones },
    lookAt: {
      type: 'expression',
      offsetFromHeadBone: [0, 0.095, 0.12],
      rangeMapHorizontalInner: { inputMaxValue: 30, outputScale: 1 },
      rangeMapHorizontalOuter: { inputMaxValue: 30, outputScale: 1 },
      rangeMapVerticalDown: { inputMaxValue: 25, outputScale: 1 },
      rangeMapVerticalUp: { inputMaxValue: 25, outputScale: 1 },
    },
    expressions: {
      preset: {
        aa: expr([bind(mouth, 'aa')]),
        ih: expr([bind(mouth, 'ih')]),
        ou: expr([bind(mouth, 'ou')]),
        ee: expr([bind(mouth, 'ee')]),
        oh: expr([bind(mouth, 'oh')]),
        blink: expr(bothEyes('blink')),
        blinkLeft: expr([bind(eyes.left, 'blink')]),
        blinkRight: expr([bind(eyes.right, 'blink')]),
        happy: expr([bind(mouth, 'happy'), ...bothEyes('happy')]),
        angry: expr([bind(mouth, 'angry'), ...bothEyes('angry')]),
        sad: expr([bind(mouth, 'sad'), ...bothEyes('sad')]),
        surprised: expr([bind(mouth, 'surprised'), ...bothEyes('surprised')]),
        lookUp: expr(bothEyes('lookUp')),
        lookDown: expr(bothEyes('lookDown')),
        lookLeft: expr(bothEyes('lookLeft')),
        lookRight: expr(bothEyes('lookRight')),
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Write + self-validate
// ---------------------------------------------------------------------------
const glb = g.toGlb();
mkdirSync(dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, glb);

const REQUIRED_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftUpperLeg', 'leftLowerLeg', 'rightUpperLeg', 'rightLowerLeg'];
const REQUIRED_EXPR = ['aa', 'ih', 'ou', 'ee', 'oh', 'blinkLeft', 'blinkRight', 'happy', 'angry', 'sad', 'surprised'];

const check = readFileSync(OUT_FILE);
const dv = new DataView(check.buffer, check.byteOffset, check.byteLength);
const fail = (msg) => {
  console.error(`[generate-default-vrm] VALIDATION FAILED: ${msg}`);
  process.exit(1);
};
if (dv.getUint32(0, true) !== 0x46546c67) fail('bad GLB magic');
if (dv.getUint32(4, true) !== 2) fail('bad GLB version');
if (dv.getUint32(8, true) !== check.byteLength) fail('length mismatch');
const jsonLen = dv.getUint32(12, true);
if (jsonLen % 4 !== 0 || dv.getUint32(16, true) !== 0x4e4f534a) fail('JSON chunk misaligned');
const binLen = dv.getUint32(20 + jsonLen, true);
if (binLen % 4 !== 0 || dv.getUint32(24 + jsonLen, true) !== 0x004e4942) fail('BIN chunk misaligned');
const parsed = JSON.parse(new TextDecoder().decode(check.subarray(20, 20 + jsonLen)));
const vrm = parsed.extensions.VRMC_vrm;
for (const b of REQUIRED_BONES) if (!vrm.humanoid.humanBones[b]) fail(`missing bone ${b}`);
for (const e of REQUIRED_EXPR) if (!vrm.expressions.preset[e]?.morphTargetBinds?.length) fail(`missing expression ${e}`);

console.log(
  `[generate-default-vrm] OK -> ${OUT_FILE} (${check.byteLength} bytes, ${parsed.nodes.length} nodes, ${parsed.meshes.length} meshes, ` +
    `${Object.keys(vrm.humanoid.humanBones).length} bones, ${Object.keys(vrm.expressions.preset).length} expressions)`,
);
