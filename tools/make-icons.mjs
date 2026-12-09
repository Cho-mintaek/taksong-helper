// 앱 아이콘 PNG 생성 (node 내장 zlib만 사용). 실행: node tools/make-icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const BG = [20, 33, 61], WHITE = [255, 255, 255], YELLOW = [251, 191, 36];

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
  return Buffer.concat([len, td, crc]);
}

// 0~1 좌표에서 픽셀 색. 그림은 가운데 70% 안에 둔다 (maskable 안전 영역).
function color(x, y) {
  const inRect = (x0, y0, x1, y1, r) => {
    const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  };
  const dist = (cx, cy) => Math.hypot(x - cx, y - cy);
  for (const wx of [0.34, 0.66]) {
    const d = dist(wx, 0.62);
    if (d <= 0.045) return YELLOW;
    if (d <= 0.085) return BG;
  }
  for (const wx of [0.34, 0.66]) if (dist(wx, 0.62) <= 0.1) return WHITE;
  if (inRect(0.2, 0.46, 0.8, 0.62, 0.04)) return WHITE;                        // 차체
  if (y >= 0.33 && y <= 0.47) {                                               // 지붕(사다리꼴)
    const t = (y - 0.33) / 0.14;
    if (x >= 0.36 - 0.08 * t && x <= 0.64 + 0.08 * t) {
      const win = y >= 0.36 && x >= 0.39 - 0.06 * t && x <= 0.61 + 0.06 * t && Math.abs(x - 0.5) > 0.012;
      return win ? BG : WHITE;
    }
  }
  return BG;
}

function png(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const c = color((x + 0.5) / size, (y + 0.5) / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const s of [192, 512]) writeFileSync(new URL(`../icons/icon-${s}.png`, import.meta.url), png(s));
console.log('icons written');
