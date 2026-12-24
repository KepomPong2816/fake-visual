#!/usr/bin/env node
/**
 * Generates the Fake Visual Studio app icons & NSIS installer banners:
 *   When branding artwork exists under docs/ on Windows:
 *     - docs/logo.png              -> public/icon.png (256x256 RGBA)
 *                                  -> build/icon.ico (256/128/64/48/32/16px)
 *     - docs/vertical_banenr.jpeg  -> build/installerSidebar.bmp (164x314, 24-bit BMP)
 *                                  -> build/uninstallerSidebar.bmp (164x314, 24-bit BMP)
 *     - docs/horizontal_banner.jpeg -> build/installerHeader.bmp (150x57, 24-bit BMP)
 *
 *   Fallback (missing docs/ art or non-Windows):
 *     - Pure-Node SDF rasterizer producing public/icon.svg and build/icon.ico (256/64/32/16px).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SVG_OUT = resolve(ROOT, 'public', 'icon.svg');
const PNG_OUT = resolve(ROOT, 'public', 'icon.png');
const ICO_OUT = resolve(ROOT, 'build', 'icon.ico');
const SIDEBAR_OUT = resolve(ROOT, 'build', 'installerSidebar.bmp');
const UNINSTALL_SIDEBAR_OUT = resolve(ROOT, 'build', 'uninstallerSidebar.bmp');
const HEADER_OUT = resolve(ROOT, 'build', 'installerHeader.bmp');

const LOGO_SRC = resolve(ROOT, 'docs', 'logo.png');
const HORIZ_SRC = resolve(ROOT, 'docs', 'horizontal_banner.jpeg');
const VERT_SRC = resolve(ROOT, 'docs', 'vertical_banenr.jpeg');

const BRANDING_SIZES = [256, 128, 64, 48, 32, 16];
const FALLBACK_SIZES = [256, 64, 32, 16];

// ---------------------------------------------------------------------------
// Shared ICO encoder
// ---------------------------------------------------------------------------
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
// Branding artwork pipeline (Windows System.Drawing, zero npm dependencies)
// ---------------------------------------------------------------------------
function psSingleQuote(value) {
  return value.replace(/'/g, "''");
}

function generateFromBrandingArtwork() {
  const tmpDir = mkdtempSync(join(tmpdir(), 'fv-icons-'));
  try {
    mkdirSync(dirname(PNG_OUT), { recursive: true });
    mkdirSync(dirname(ICO_OUT), { recursive: true });

    const sizeList = BRANDING_SIZES.join(',');
    const psScript = [
      "Add-Type -AssemblyName System.Drawing",
      "$ErrorActionPreference = 'Stop'",
      "function New-HighQualityBitmap([int]$w, [int]$h, [System.Drawing.Imaging.PixelFormat]$fmt) {",
      "  return New-Object System.Drawing.Bitmap($w, $h, $fmt)",
      "}",
      "function Set-HighQualityGraphics([System.Drawing.Graphics]$g) {",
      "  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic",
      "  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality",
      "  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality",
      "  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality",
      "}",
      "function Save-CoverCropBmp([string]$srcPath, [string]$dstPath, [int]$dstW, [int]$dstH, [double]$xBias, [double]$yBias) {",
      "  $src = [System.Drawing.Image]::FromFile($srcPath)",
      "  $dst = New-HighQualityBitmap $dstW $dstH ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)",
      "  try {",
      "    $srcRatio = $src.Width / [double]$src.Height",
      "    $dstRatio = $dstW / [double]$dstH",
      "    if ($srcRatio -gt $dstRatio) {",
      "      $cropH = $src.Height",
      "      $cropW = [int][math]::Round($cropH * $dstRatio)",
      "    } else {",
      "      $cropW = $src.Width",
      "      $cropH = [int][math]::Round($cropW / $dstRatio)",
      "    }",
      "    $cropW = [math]::Min($src.Width, $cropW)",
      "    $cropH = [math]::Min($src.Height, $cropH)",
      "    $srcX = [int][math]::Round(($src.Width - $cropW) * $xBias)",
      "    $srcY = [int][math]::Round(($src.Height - $cropH) * $yBias)",
      "    if ($srcX -lt 0) { $srcX = 0 }",
      "    if ($srcY -lt 0) { $srcY = 0 }",
      "    if ($srcX + $cropW -gt $src.Width) { $srcX = $src.Width - $cropW }",
      "    if ($srcY + $cropH -gt $src.Height) { $srcY = $src.Height - $cropH }",
      "    $g = [System.Drawing.Graphics]::FromImage($dst)",
      "    try {",
      "      Set-HighQualityGraphics $g",
      "      $g.Clear([System.Drawing.Color]::FromArgb(11, 14, 20))",
      "      $attrs = New-Object System.Drawing.Imaging.ImageAttributes",
      "      $attrs.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)",
      "      try {",
      "        $dstRect = New-Object System.Drawing.Rectangle(0, 0, $dstW, $dstH)",
      "        $g.DrawImage($src, $dstRect, $srcX, $srcY, $cropW, $cropH, [System.Drawing.GraphicsUnit]::Pixel, $attrs)",
      "      } finally { $attrs.Dispose() }",
      "    } finally { $g.Dispose() }",
      "    $dst.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Bmp)",
      "  } finally {",
      "    $dst.Dispose()",
      "    $src.Dispose()",
      "  }",
      "}",
      `$logoPath = '${psSingleQuote(LOGO_SRC)}'`,
      `$horizPath = '${psSingleQuote(HORIZ_SRC)}'`,
      `$vertPath = '${psSingleQuote(VERT_SRC)}'`,
      `$outPng = '${psSingleQuote(PNG_OUT)}'`,
      `$outSidebar = '${psSingleQuote(SIDEBAR_OUT)}'`,
      `$outUnSidebar = '${psSingleQuote(UNINSTALL_SIDEBAR_OUT)}'`,
      `$outHeader = '${psSingleQuote(HEADER_OUT)}'`,
      `$tmpDir = '${psSingleQuote(tmpDir)}'`,
      "$logo = [System.Drawing.Image]::FromFile($logoPath)",
      "try {",
      `  foreach ($sz in @(${sizeList})) {`,
      "    $bmp = New-HighQualityBitmap $sz $sz ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)",
      "    try {",
      "      $g = [System.Drawing.Graphics]::FromImage($bmp)",
      "      try {",
      "        Set-HighQualityGraphics $g",
      "        $g.Clear([System.Drawing.Color]::Transparent)",
      "        $attrs = New-Object System.Drawing.Imaging.ImageAttributes",
      "        $attrs.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)",
      "        try {",
      "          $dstRect = New-Object System.Drawing.Rectangle(0, 0, $sz, $sz)",
      "          $g.DrawImage($logo, $dstRect, 0, 0, $logo.Width, $logo.Height, [System.Drawing.GraphicsUnit]::Pixel, $attrs)",
      "        } finally { $attrs.Dispose() }",
      "      } finally { $g.Dispose() }",
      "      $pngPath = Join-Path $tmpDir \"icon-$sz.png\"",
      "      $bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)",
      "      if ($sz -eq 256) { Copy-Item -LiteralPath $pngPath -Destination $outPng -Force }",
      "    } finally { $bmp.Dispose() }",
      "  }",
      "} finally { $logo.Dispose() }",
      "Save-CoverCropBmp $vertPath $outSidebar 164 314 0.0 0.5",
      "Copy-Item -LiteralPath $outSidebar -Destination $outUnSidebar -Force",
      "Save-CoverCropBmp $horizPath $outHeader 150 57 0.5 0.35",
    ].join('\n');

    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
      stdio: 'inherit',
    });

    const images = BRANDING_SIZES.map((size) => ({
      size,
      png: readFileSync(join(tmpDir, `icon-${size}.png`)),
    }));
    const ico = encodeIco(images);
    writeFileSync(ICO_OUT, ico);

    console.log(`[generate-icons] Branding OK -> ${PNG_OUT} (256x256 RGBA)`);
    console.log(`[generate-icons] Branding OK -> ${ICO_OUT} (${BRANDING_SIZES.join('/')}px, ${ico.length} bytes)`);
    console.log(`[generate-icons] Branding OK -> ${SIDEBAR_OUT} (164x314 24-bit BMP)`);
    console.log(`[generate-icons] Branding OK -> ${UNINSTALL_SIDEBAR_OUT} (164x314 24-bit BMP)`);
    console.log(`[generate-icons] Branding OK -> ${HEADER_OUT} (150x57 24-bit BMP)`);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Fallback procedural Bot-Mascot SVG + SDF rasterizer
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

const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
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
    raw[y * (size * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function encodeSolid24Bmp(width, height, r, g, b) {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const buf = Buffer.alloc(54 + pixelBytes);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(54 + pixelBytes, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(pixelBytes, 34);
  for (let y = 0; y < height; y++) {
    const rowOff = 54 + y * rowStride;
    for (let x = 0; x < width; x++) {
      const p = rowOff + x * 3;
      buf[p] = b;
      buf[p + 1] = g;
      buf[p + 2] = r;
    }
  }
  return buf;
}

function generateFallback() {
  mkdirSync(dirname(SVG_OUT), { recursive: true });
  mkdirSync(dirname(ICO_OUT), { recursive: true });
  writeFileSync(SVG_OUT, svg);
  const images = FALLBACK_SIZES.map((size) => ({ size, png: encodePng(size, rasterize(size)) }));
  const ico = encodeIco(images);
  writeFileSync(ICO_OUT, ico);
  if (!existsSync(PNG_OUT)) writeFileSync(PNG_OUT, images[0].png);
  if (!existsSync(SIDEBAR_OUT)) writeFileSync(SIDEBAR_OUT, encodeSolid24Bmp(164, 314, 11, 14, 20));
  if (!existsSync(UNINSTALL_SIDEBAR_OUT)) writeFileSync(UNINSTALL_SIDEBAR_OUT, encodeSolid24Bmp(164, 314, 11, 14, 20));
  if (!existsSync(HEADER_OUT)) writeFileSync(HEADER_OUT, encodeSolid24Bmp(150, 57, 11, 14, 20));
  console.log(`[generate-icons] Fallback OK -> ${SVG_OUT}`);
  console.log(`[generate-icons] Fallback OK -> ${PNG_OUT} (256x256 RGBA)`);
  console.log(`[generate-icons] Fallback OK -> ${ICO_OUT} (${FALLBACK_SIZES.join('/')}px, ${ico.length} bytes)`);
}

// ---------------------------------------------------------------------------
const hasBranding =
  process.platform === 'win32' &&
  existsSync(LOGO_SRC) &&
  existsSync(HORIZ_SRC) &&
  existsSync(VERT_SRC);

if (hasBranding) {
  generateFromBrandingArtwork();
} else if (
  existsSync(ICO_OUT) &&
  existsSync(PNG_OUT) &&
  existsSync(SIDEBAR_OUT) &&
  existsSync(UNINSTALL_SIDEBAR_OUT) &&
  existsSync(HEADER_OUT)
) {
  console.log('[generate-icons] Existing branding assets detected; skipping procedural fallback.');
} else {
  generateFallback();
}
