#!/usr/bin/env node
/**
 * Generates the Fake Visual Studio app icon (Bot-Mascot broadcast head):
 *   - public/icon.svg               (favicon / renderer)
 *   - build/icon.ico (256/64/32/16) (electron-builder win.icon + Tray)
 *
 * Pure Node (zlib only): shapes are rasterized with analytic signed-distance
 * anti-aliasing so the ICO matches the SVG without native image dependencies.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SVG_OUT = resolve(ROOT, 'public', 'icon.svg');
const ICO_OUT = resolve(ROOT, 'build', 'icon.ico');
const SIZES = [256, 64, 32, 16];

// ---------------------------------------------------------------------------
// Shared design (256-unit canvas)
// ---------------------------------------------------------------------------
const C = {
  bgTop: '#171D2B',
  bgBottom: '#0B0E14',
  border: '#1E2636',
  band: '#6366F1',
  helmet: '#252D40',
  visor: '#05070C',
  eye: '#22D3EE',
  mouth: '#67E8F9',
  antenna: '#94A3B8',
  live: '#F43F5E',
};
const HEAD = { cx: 128, cy: 140, r: 70 };

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------
const arcPath = (cx, cy, r, a0, a1) => {
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};
const deg = (d) => (d * Math.PI) / 180;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.bgTop}"/>
      <stop offset="1" stop-color="${C.bgBottom}"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="256" height="256" rx="56" fill="url(#bg)"/>
  <rect x="3" y="3" width="250" height="250" rx="53" fill="none" stroke="${C.border}" stroke-width="6"/>
  <line x1="128" y1="70" x2="128" y2="50" stroke="${C.antenna}" stroke-width="7" stroke-linecap="round"/>
  <circle cx="128" cy="44" r="10" fill="${C.live}"/>
  <path d="${arcPath(HEAD.cx, HEAD.cy, 86, deg(200), deg(340))}" fill="none" stroke="${C.band}" stroke-width="14" stroke-linecap="round"/>
  <rect x="30" y="114" width="28" height="58" rx="12" fill="${C.band}"/>
  <rect x="198" y="114" width="28" height="58" rx="12" fill="${C.band}"/>
  <circle cx="${HEAD.cx}" cy="${HEAD.cy}" r="${HEAD.r}" fill="${C.helmet}"/>
  <rect x="74" y="106" width="108" height="70" rx="32" fill="${C.visor}"/>
  <ellipse cx="106" cy="134" rx="11" ry="14" fill="${C.eye}"/>
  <ellipse cx="150" cy="134" rx="11" ry="14" fill="${C.eye}"/>
  <path d="${arcPath(128, 140, 24, deg(35), deg(145))}" fill="none" stroke="${C.mouth}" stroke-width="7" stroke-linecap="round"/>
</svg>
`;

// ---------------------------------------------------------------------------
// SDF rasterizer
// ---------------------------------------------------------------------------
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const sdCircle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
const sdEllipse = (x, y, cx, cy, rx, ry) => {
  const k = Math.hypot((x - cx) / rx, (y - cy) / ry);
  return (k - 1) * Math.min(rx, ry);
};
const sdRoundRect = (x, y, x0, y0, w, h, r) => {
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  const qx = Math.abs(x - cx) - (w / 2 - r);
  const qy = Math.abs(y - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const sdSegment = (x, y, ax, ay, bx, by, w) => {
  const pax = x - ax;
  const pay = y - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const t = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * t, pay - bay * t) - w / 2;
};
const sdArc = (x, y, cx, cy, r, a0, a1, w) => {
  let a = Math.atan2(y - cy, x - cx);
  if (a < 0) a += 2 * Math.PI;
  const inRange = a0 <= a1 ? a >= a0 && a <= a1 : a >= a0 || a <= a1;
  if (inRange) return Math.abs(Math.hypot(x - cx, y - cy) - r) - w / 2;
  const e0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)];
  const e1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
  return Math.min(Math.hypot(x - e0[0], y - e0[1]), Math.hypot(x - e1[0], y - e1[1])) - w / 2;
};

const layers = [
  { sd: (x, y) => sdRoundRect(x, y, 0, 0, 256, 256, 56), color: (x, y) => mix(hex(C.bgTop), hex(C.bgBottom), y / 256) },
  { sd: (x, y) => Math.max(sdRoundRect(x, y, 0, 0, 256, 256, 56), -sdRoundRect(x, y, 6, 6, 244, 244, 50)), color: () => hex(C.border) },
  { sd: (x, y) => sdSegment(x, y, 128, 70, 128, 50, 7), color: () => hex(C.antenna) },
  { sd: (x, y) => sdCircle(x, y, 128, 44, 10), color: () => hex(C.live) },
  { sd: (x, y) => sdArc(x, y, HEAD.cx, HEAD.cy, 86, deg(200), deg(340), 14), color: () => hex(C.band) },
  { sd: (x, y) => sdRoundRect(x, y, 30, 114, 28, 58, 12), color: () => hex(C.band) },
  { sd: (x, y) => sdRoundRect(x, y, 198, 114, 28, 58, 12), color: () => hex(C.band) },
  { sd: (x, y) => sdCircle(x, y, HEAD.cx, HEAD.cy, HEAD.r), color: () => hex(C.helmet) },
  { sd: (x, y) => sdRoundRect(x, y, 74, 106, 108, 70, 32), color: () => hex(C.visor) },
  { sd: (x, y) => sdEllipse(x, y, 106, 134, 11, 14), color: () => hex(C.eye) },
  { sd: (x, y) => sdEllipse(x, y, 150, 134, 11, 14), color: () => hex(C.eye) },
  { sd: (x, y) => sdArc(x, y, 128, 140, 24, deg(35), deg(145), 7), color: () => hex(C.mouth) },
];

function mix(a, b, t) {
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
}

function rasterize(size) {
  const px = 256 / size;
  const rgba = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) * px;
      const y = (j + 0.5) * px;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const layer of layers) {
        const cov = Math.max(0, Math.min(1, 0.5 - layer.sd(x, y) / px));
        if (cov <= 0) continue;
        const [lr, lg, lb] = layer.color(x, y);
        // premultiplied "over"
        r = lr * cov + r * (1 - cov);
        g = lg * cov + g * (1 - cov);
        b = lb * cov + b * (1 - cov);
        a = cov + a * (1 - cov);
      }
      const o = (j * size + i) * 4;
      rgba[o] = a > 0 ? Math.round(r / a) : 0;
      rgba[o + 1] = a > 0 ? Math.round(g / a) : 0;
      rgba[o + 2] = a > 0 ? Math.round(b / a) : 0;
      rgba[o + 3] = Math.round(a * 255);
    }
  }
  return rgba;
}

// ---------------------------------------------------------------------------
// PNG + ICO encoders
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // icon
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach(({ size, png }, i) => {
    const o = i * 16;
    dir[o] = size >= 256 ? 0 : size;
    dir[o + 1] = size >= 256 ? 0 : size;
    dir[o + 2] = 0;
    dir[o + 3] = 0;
    dir.writeUInt16LE(1, o + 4); // planes
    dir.writeUInt16LE(32, o + 6); // bpp
    dir.writeUInt32LE(png.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += png.length;
  });
  return Buffer.concat([header, dir, ...images.map((im) => im.png)]);
}

// ---------------------------------------------------------------------------
mkdirSync(dirname(SVG_OUT), { recursive: true });
mkdirSync(dirname(ICO_OUT), { recursive: true });
writeFileSync(SVG_OUT, svg);
const images = SIZES.map((size) => ({ size, png: encodePng(size, rasterize(size)) }));
const ico = encodeIco(images);
writeFileSync(ICO_OUT, ico);
console.log(`[generate-icons] OK -> ${SVG_OUT}`);
console.log(`[generate-icons] OK -> ${ICO_OUT} (${SIZES.join('/')}px, ${ico.length} bytes)`);
