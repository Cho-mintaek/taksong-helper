// 무압축(store) ZIP 쓰기/읽기. 사진은 이미 JPEG로 압축돼 있어 압축 이득이 거의 없다.
// ZIP64는 지원하지 않는다 (파일 하나, 전체 모두 4GB 미만).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
           date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}

const UTF8_FLAG = 0x0800;

export function createZip(entries) {
  const enc = new TextEncoder();
  const prepared = entries.map((e) => ({ name: enc.encode(e.name), data: e.data, crc: crc32(e.data), ...dosTime(e.date ?? new Date()) }));
  const localSize = prepared.reduce((s, e) => s + 30 + e.name.length + e.data.length, 0);
  const centralSize = prepared.reduce((s, e) => s + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const v = new DataView(out.buffer);
  let p = 0;
  const offsets = [];

  for (const e of prepared) {
    offsets.push(p);
    v.setUint32(p, 0x04034b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, UTF8_FLAG, true);
    v.setUint16(p + 8, 0, true); v.setUint16(p + 10, e.time, true); v.setUint16(p + 12, e.date, true);
    v.setUint32(p + 14, e.crc, true); v.setUint32(p + 18, e.data.length, true); v.setUint32(p + 22, e.data.length, true);
    v.setUint16(p + 26, e.name.length, true); v.setUint16(p + 28, 0, true);
    out.set(e.name, p + 30); out.set(e.data, p + 30 + e.name.length);
    p += 30 + e.name.length + e.data.length;
  }

  const cdStart = p;
  prepared.forEach((e, i) => {
    v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); v.setUint16(p + 6, 20, true);
    v.setUint16(p + 8, UTF8_FLAG, true); v.setUint16(p + 10, 0, true); v.setUint16(p + 12, e.time, true);
    v.setUint16(p + 14, e.date, true); v.setUint32(p + 16, e.crc, true); v.setUint32(p + 20, e.data.length, true);
    v.setUint32(p + 24, e.data.length, true); v.setUint16(p + 28, e.name.length, true);
    // extra, comment, disk, internal attr = 0; external attr = 0
    v.setUint32(p + 42, offsets[i], true);
    out.set(e.name, p + 46);
    p += 46 + e.name.length;
  });

  v.setUint32(p, 0x06054b50, true);
  v.setUint16(p + 8, prepared.length, true); v.setUint16(p + 10, prepared.length, true);
  v.setUint32(p + 12, p - cdStart, true); v.setUint32(p + 16, cdStart, true);
  return out;
}

export function readZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xFFFF); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP 파일이 아닙니다');

  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = [];
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 파일이 아닙니다');
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (method !== 0) throw new Error('지원하지 않는 ZIP 형식입니다');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    out.push({ name, data: buf.slice(start, start + size) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
