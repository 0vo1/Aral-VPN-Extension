// Generates the Aral VPN toolbar icons: a mocha rounded square with an ivory
// "A" peak (idle) and a sand square with a mocha peak (connected).
//
//   node tools/make-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'extension', 'icons');
mkdirSync(outDir, { recursive: true });

const MOCHA = [0x6f, 0x4e, 0x37];
const CHOCOLATE = [0x2c, 0x1b, 0x12];
const SAND = [0xc9, 0xb3, 0x9b];
const IVORY = [0xfa, 0xf6, 0xf0];

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
}

function png(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// Unit-square geometry (0..1) so one shape set works at every size.
const A_SHAPES = [
  // left leg
  [[0.5, 0.2], [0.34, 0.72], [0.405, 0.72], [0.5, 0.36]],
  // right leg
  [[0.5, 0.2], [0.66, 0.72], [0.595, 0.72], [0.5, 0.36]],
  // crossbar
  [[0.395, 0.545], [0.605, 0.545], [0.615, 0.61], [0.385, 0.61]]
];

function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function insideMark(x, y) {
  return A_SHAPES.some((shape) => pointInPolygon(x, y, shape));
}

function insideRoundedSquare(x, y, radius) {
  const cx = Math.min(Math.max(x, radius), 1 - radius);
  const cy = Math.min(Math.max(y, radius), 1 - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function render(size, background, foreground, compact) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 3;
  const radius = size <= 32 ? 0.16 : 0.2;
  // Leave a little air around the mark so the toolbar icon does not feel heavy.
  const markScale = compact ? 0.78 : 0.72;
  const offset = (1 - markScale) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgHits = 0;
      let fgHits = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = (x + (sx + 0.5) / samples) / size;
          const py = (y + (sy + 0.5) / samples) / size;
          if (!insideRoundedSquare(px, py, radius)) continue;
          bgHits++;
          const mx = (px - offset) / markScale;
          const my = (py - offset) / markScale;
          if (mx >= 0 && mx <= 1 && my >= 0 && my <= 1 && insideMark(mx, my)) fgHits++;
        }
      }
      const total = samples * samples;
      const alpha = bgHits / total;
      if (alpha === 0) continue;
      const fgRatio = fgHits / Math.max(bgHits, 1);
      const index = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        rgba[index + c] = Math.round(background[c] * (1 - fgRatio) + foreground[c] * fgRatio);
      }
      rgba[index + 3] = Math.round(alpha * 255);
    }
  }
  return png(size, size, rgba);
}

const sizes = [16, 32, 48, 128];
for (const size of sizes) {
  const compact = size <= 32;
  writeFileSync(join(outDir, `icon${size}.png`), render(size, MOCHA, IVORY, compact));
  writeFileSync(join(outDir, `icon${size}-on.png`), render(size, SAND, CHOCOLATE, compact));
  console.log(`icons/icon${size}.png + icon${size}-on.png`);
}
console.log('done');
