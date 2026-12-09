import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoFileName, safePlate, stampLines, formatWon, formatMinutes, formatStamp, formatDateTime, formatDateKey } from '../js/core/names.js';

const t = new Date(2026, 11, 9, 14, 32).getTime();

test('원본 파일 이름 규칙', () => {
  assert.equal(photoFileName({ plate: '12가 3456' }, { stage: 'pickup', slot: 'front' }, t), '탁송_20261209_1432_12가3456_인수_앞.jpg');
});
test('번호 없음, 추가 사진', () => {
  assert.equal(photoFileName({ plate: '' }, { stage: 'dropoff', slot: 'extra' }, t, 2), '탁송_20261209_1432_번호미상_인계_추가2.jpg');
});
test('파일 이름에 못 쓰는 문자 제거', () => {
  assert.equal(safePlate('12/가:3*4?5"6<>|'), '12가3456');
  assert.equal(safePlate(undefined), '번호미상');
  assert.equal(safePlate('   '), '번호미상');
});
test('사진 글자 줄', () => {
  assert.deepEqual(stampLines({ plate: '12가3456' }, { stage: 'pickup', slot: 'dash', source: 'gallery' }, t), ['2026-12-09 14:32', '12가3456 · 인수 · 계기판', '갤러리']);
  assert.deepEqual(stampLines({ plate: '' }, { stage: 'dropoff', slot: 'extra', source: 'camera' }, t, 1), ['2026-12-09 14:32', '번호미상 · 인계 · 추가1']);
});
test('시각 포맷', () => {
  assert.equal(formatStamp(t), '20261209_1432');
  assert.equal(formatDateTime(t), '2026-12-09 14:32');
  assert.equal(formatDateKey(t), '2026-12-09');
});
test('원 표시', () => {
  assert.equal(formatWon(23215), '23,215원');
  assert.equal(formatWon(-500), '-500원');
  assert.equal(formatWon(0), '0원');
});
test('분 표시', () => {
  assert.equal(formatMinutes(150), '2시간 30분');
  assert.equal(formatMinutes(45), '45분');
  assert.equal(formatMinutes(120), '2시간');
  assert.equal(formatMinutes(0), '0분');
});
