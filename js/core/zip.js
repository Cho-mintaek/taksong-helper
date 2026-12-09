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

const NOT_ZIP = 'ZIP 파일이 아닙니다';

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

// ---- Blob 기반: 사진을 메모리에 한꺼번에 올리지 않는다 ----

function localHeader(name, crc, size, t) {
  const h = new Uint8Array(30 + name.length);
  const v = new DataView(h.buffer);
  v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, UTF8_FLAG, true);
  v.setUint16(10, t.time, true); v.setUint16(12, t.date, true);
  v.setUint32(14, crc, true); v.setUint32(18, size, true); v.setUint32(22, size, true);
  v.setUint16(26, name.length, true);
  h.set(name, 30);
  return h;
}

function centralHeader(name, crc, size, t, offset) {
  const h = new Uint8Array(46 + name.length);
  const v = new DataView(h.buffer);
  v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true);
  v.setUint16(8, UTF8_FLAG, true); v.setUint16(12, t.time, true); v.setUint16(14, t.date, true);
  v.setUint32(16, crc, true); v.setUint32(20, size, true); v.setUint32(24, size, true);
  v.setUint16(28, name.length, true); v.setUint32(42, offset, true);
  h.set(name, 46);
  return h;
}

// entries: { name, data: Blob|Uint8Array, date? }. 사진은 CRC 계산 때 한 장씩만 읽는다.
export async function createZipBlob(entries) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const bytes = e.data instanceof Uint8Array ? e.data : new Uint8Array(await e.data.arrayBuffer());
    const crc = crc32(bytes);
    const t = dosTime(e.date ?? new Date());
    const lh = localHeader(name, crc, bytes.length, t);
    parts.push(lh, e.data);
    central.push(centralHeader(name, crc, bytes.length, t, offset));
    offset += lh.length + bytes.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
  v.setUint32(12, cdSize, true); v.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

const bytesOf = async (blob, start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer());

// 반환: { name, blob }[]. 각 blob은 원본 ZIP의 조각이라 바로 메모리에 올라오지 않는다.
export async function readZipBlob(zip) {
  if (zip.size < 22) throw new Error(NOT_ZIP);
  const tailStart = Math.max(0, zip.size - 22 - 0xFFFF);
  const tail = await bytesOf(zip, tailStart, zip.size);
  const tv = new DataView(tail.buffer);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error(NOT_ZIP);
  const count = tv.getUint16(eocd + 10, true);
  const cdSize = tv.getUint32(eocd + 12, true);
  const cdStart = tv.getUint32(eocd + 16, true);
  if (cdStart + cdSize > zip.size) throw new Error(NOT_ZIP);

  const cd = await bytesOf(zip, cdStart, cdStart + cdSize);
  const v = new DataView(cd.buffer);
  const dec = new TextDecoder();
  const out = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cd.length || v.getUint32(p, true) !== 0x02014b50) throw new Error(NOT_ZIP);
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    if (p + 46 + nameLen > cd.length) throw new Error(NOT_ZIP);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nameLen));
    if (method !== 0) throw new Error('지원하지 않는 ZIP 형식입니다');
    if (local + 30 > zip.size) throw new Error(NOT_ZIP);
    const lh = await bytesOf(zip, local, local + 30);
    const lv = new DataView(lh.buffer);
    if (lv.getUint32(0, true) !== 0x04034b50) throw new Error(NOT_ZIP);
    const start = local + 30 + lv.getUint16(26, true) + lv.getUint16(28, true);
    if (start + size > zip.size) throw new Error(NOT_ZIP);
    out.push({ name, blob: zip.slice(start, start + size) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
