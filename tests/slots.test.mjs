import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyFixedSlots, assignBatch, duplicateFixedSlots, splitPhotos } from '../js/core/slots.js';
import { FIXED_SLOTS } from '../js/core/names.js';

test('빈 고정 칸', () => {
  assert.deepEqual(emptyFixedSlots([{ slot: 'rear' }, { slot: 'extra' }, { slot: 'wheel' }]), FIXED_SLOTS.filter((s) => s !== 'rear'));
});
test('시각 순서로 빈 칸 배정', () => {
  assert.deepEqual(assignBatch([{ lastModified: 30 }, { lastModified: 10 }, { lastModified: 20 }], [{ slot: 'front' }]),
    { order: [1, 2, 0], slots: ['frontLeft', 'leftFront', 'leftRear'] });
});
test('남는 사진은 추가 칸', () => {
  const files = Array.from({ length: FIXED_SLOTS.length + 2 }, (_, i) => ({ lastModified: i }));
  assert.deepEqual(assignBatch(files, []).slots, [...FIXED_SLOTS, 'extra', 'extra']);
});
test('같은 시각이면 원래 순서', () => {
  assert.deepEqual(assignBatch([{ lastModified: 5 }, { lastModified: 5 }], []).order, [0, 1]);
});
test('고정 칸 중복', () => {
  assert.deepEqual(duplicateFixedSlots(['front', 'extra', 'front', 'extra', 'rear']), ['front']);
  assert.deepEqual(duplicateFixedSlots(['front', 'rear', 'extra', 'extra']), []);
});
test('예전 칸 사진은 추가 줄로', () => {
  const a = { slot: 'front', savedAt: 1 }, b = { slot: 'left', savedAt: 3 }, c = { slot: 'extra', savedAt: 2 }, d = { slot: 'wheel', savedAt: 4 };
  const { fixed, extras } = splitPhotos([d, b, a, c]);
  assert.equal(fixed.get('front'), a);
  assert.equal(fixed.size, 1);
  assert.deepEqual(extras, [c, b, d]);
});
