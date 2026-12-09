import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { crc32, createZip, readZip } from '../js/core/zip.js';

const enc = new TextEncoder();
const photo = Uint8Array.from({ length: 1024 }, (_, i) => (i * 37) % 256);
const entries = [
  { name: 'backup.json', data: enc.encode('{"a":1}') },
  { name: 'photos/가나.jpg', data: photo },
];

test('crc32 표준 값', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xCBF43926);
});
test('ZIP 왕복', () => {
  const out = readZip(createZip(entries));
  assert.deepEqual(out.map((e) => e.name), ['backup.json', 'photos/가나.jpg']);
  assert.deepEqual(out[1].data, photo);
  assert.equal(new TextDecoder().decode(out[0].data), '{"a":1}');
});
test('ZIP 아님', () => {
  assert.throws(() => readZip(new Uint8Array(10)), /ZIP 파일이 아닙니다/);
});
test('python zipfile로 열림', () => {
  const p = join(mkdtempSync(join(tmpdir(), 'zt-')), 't.zip');
  writeFileSync(p, createZip(entries));
  const out = execFileSync('python', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; sys.stdout.buffer.write("|".join(z.namelist()).encode("utf-8"))', p]);
  assert.equal(out.toString('utf8'), 'backup.json|photos/가나.jpg');
});

import { createZipBlob, readZipBlob } from '../js/core/zip.js';
test('Blob ZIP: 사진 Blob을 통째로 복사하지 않고 묶기, 나눠 읽기', async () => {
  const zip = await createZipBlob([
    { name: 'backup.json', data: enc.encode('{"a":1}') },
    { name: 'photos/가나.jpg', data: new Blob([photo], { type: 'image/jpeg' }) },
  ]);
  assert.ok(zip instanceof Blob);
  // 기존 readZip과 호환
  assert.deepEqual(readZip(new Uint8Array(await zip.arrayBuffer())).map((e) => e.name), ['backup.json', 'photos/가나.jpg']);
  const out = await readZipBlob(zip);
  assert.deepEqual(out.map((e) => e.name), ['backup.json', 'photos/가나.jpg']);
  assert.ok(out[1].blob instanceof Blob);
  assert.deepEqual(new Uint8Array(await out[1].blob.arrayBuffer()), photo);
  assert.equal(await out[0].blob.text(), '{"a":1}');
});
test('Blob ZIP: 잘린 파일은 ZIP 아님 오류', async () => {
  const zip = await createZipBlob([{ name: 'a.txt', data: enc.encode('hello') }]);
  await assert.rejects(readZipBlob(zip.slice(0, zip.size - 5)), /ZIP 파일이 아닙니다/);
  await assert.rejects(readZipBlob(new Blob([new Uint8Array(3)])), /ZIP 파일이 아닙니다/);
});
