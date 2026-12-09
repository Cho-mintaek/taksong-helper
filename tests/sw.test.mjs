import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const src = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const files = [...src.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter((f) => f !== '');

test('서비스 워커는 HTTP 캐시를 거치지 않고 새로 받는다', () => {
  assert.match(src, /cache: 'reload'/);
});
test('캐시 목록의 파일이 모두 존재', () => {
  for (const f of files) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
});
test('js 파일이 모두 캐시 목록에 있다', () => {
  const js = [...readdirSync(new URL('../js', import.meta.url), { recursive: true })].filter((f) => f.endsWith('.js')).map((f) => `js/${f.replace(/\\/g, '/')}`);
  for (const f of js) assert.ok(files.includes(f), `${f} 누락`);
});
test('새 버전은 열린 창이 모두 닫힌 뒤에 적용 (옛 모듈과 새 모듈이 섞이지 않게)', () => {
  assert.doesNotMatch(src, /skipWaiting\(/);
});
