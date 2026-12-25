import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function roundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function rot(px, py, cx, cy, deg) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  const x = px - cx, y = py - cy;
  return [cx + x * c - y * s, cy + x * s + y * c];
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = px - ax, wy = py - ay;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

// Bold "!" bluff-challenge glyph centered inside the front peeking card
function inBang(x, y) {
  const stem = segDist(x, y, 0, -0.42, 0, 0.14) < 0.115;
  const dot = Math.hypot(x, y - 0.37) < 0.115;
  return stem || dot;
}

function renderPNG(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const bg = [0x34, 0x57, 0x47];
  const bgDark = [0x1f, 0x35, 0x2b];
  const cardBack = [0x2b, 0x47, 0x3a];
  const cardBackLine = [0xe8, 0xe2, 0xd4];
  const cardFront = [0xfb, 0xf9, 0xf4];
  const crimson = [0xb8, 0x32, 0x27];
  const gold = [0xc9, 0x97, 0x33];

  const ss = 2;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let rAcc = 0, gAcc = 0, bAcc = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const rad = Math.hypot(u - 0.5, v - 0.5);
          const t = Math.min(1, rad / 0.72);
          let col = [
            bg[0] + (bgDark[0] - bg[0]) * t * 0.6,
            bg[1] + (bgDark[1] - bg[1]) * t * 0.6,
            bg[2] + (bgDark[2] - bg[2]) * t * 0.6
          ];

          // Thick stacked face-down discard pile behind
          for (let layer = 2; layer >= 0; layer--) {
            const ox = 0.37 - layer * 0.025;
            const oy = 0.51 + layer * 0.022;
            const [bx, by] = rot(u, v, ox, oy, -14 + layer * 4);
            const dBack = roundedRect(bx, by, ox, oy, 0.19, 0.27, 0.036);
            if (dBack < 0) {
              col = dBack > -0.015 ? cardBackLine : cardBack;
              const inner = roundedRect(bx, by, ox, oy, 0.145, 0.22, 0.02);
              if (inner > -0.008 && inner < 0) col = gold;
            }
          }

          // Front peeking card with crimson border and bold "!" challenge mark
          const [fx, fy] = rot(u, v, 0.58, 0.48, 8);
          const dShadow = roundedRect(fx - 0.018, fy - 0.022, 0.58, 0.48, 0.22, 0.30, 0.042);
          if (dShadow < 0 && roundedRect(fx, fy, 0.58, 0.48, 0.22, 0.30, 0.042) >= 0) {
            col = [col[0] * 0.55, col[1] * 0.55, col[2] * 0.55];
          }
          const dFront = roundedRect(fx, fy, 0.58, 0.48, 0.22, 0.30, 0.042);
          if (dFront < 0) {
            col = dFront > -0.016 ? crimson : cardFront;
            const lx = (fx - 0.58) / 0.25;
            const ly = (fy - 0.48) / 0.25;
            if (inBang(lx, ly)) col = crimson;
            const c1 = Math.abs(fx - 0.43) + Math.abs(fy - 0.26);
            if (c1 < 0.032) col = gold;
            const c2 = Math.abs(fx - 0.73) + Math.abs(fy - 0.70);
            if (c2 < 0.032) col = gold;
          }

          rAcc += col[0]; gAcc += col[1]; bAcc += col[2];
        }
      }
      const off = y * (size * 3 + 1) + 1 + x * 3;
      raw[off] = Math.round(rAcc / (ss * ss));
      raw[off + 1] = Math.round(gAcc / (ss * ss));
      raw[off + 2] = Math.round(bAcc / (ss * ss));
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  writeFileSync(`icons/app-${n}.png`, renderPNG(n));
}
console.log('Generated icons: 180, 192, 512');
