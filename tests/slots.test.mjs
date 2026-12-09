import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyFixedSlots, assignBatch, duplicateFixedSlots } from '../js/core/slots.js';

test('빈 고정 칸', () => {
  assert.deepEqual(emptyFixedSlots([{ slot: 'rear' }, { slot: 'extra' }]), ['front', 'left', 'right', 'dash', 'wheel']);
});
test('시각 순서로 빈 칸 배정', () => {
  assert.deepEqual(assignBatch([{ lastModified: 30 }, { lastModified: 10 }, { lastModified: 20 }], [{ slot: 'front' }]),
    { order: [1, 2, 0], slots: ['rear', 'left', 'right'] });
});
test('남는 사진은 추가 칸', () => {
  const files = Array.from({ length: 8 }, (_, i) => ({ lastModified: i }));
  assert.deepEqual(assignBatch(files, []).slots, ['front', 'rear', 'left', 'right', 'dash', 'wheel', 'extra', 'extra']);
});
test('같은 시각이면 원래 순서', () => {
  assert.deepEqual(assignBatch([{ lastModified: 5 }, { lastModified: 5 }], []).order, [0, 1]);
});
test('고정 칸 중복', () => {
  assert.deepEqual(duplicateFixedSlots(['front', 'extra', 'front', 'extra', 'rear']), ['front']);
  assert.deepEqual(duplicateFixedSlots(['front', 'rear', 'extra', 'extra']), []);
});
