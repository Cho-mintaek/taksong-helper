// 사진 칸 배정 규칙 (순수 함수): 연속 촬영 순서, 한 번에 올리기 배정.
import { FIXED_SLOTS } from './names.js';

export function emptyFixedSlots(photos) {
  const used = new Set(photos.map((p) => p.slot));
  return FIXED_SLOTS.filter((s) => !used.has(s));
}

// 파일을 찍은 시각 순서로 정렬해 빈 고정 칸에 차례로 넣고, 남으면 추가 칸.
export function assignBatch(files, photos) {
  const order = files.map((_, i) => i).sort((a, b) => (files[a].lastModified - files[b].lastModified) || (a - b));
  const empty = emptyFixedSlots(photos);
  const slots = order.map((_, i) => empty[i] ?? 'extra');
  return { order, slots };
}

export function duplicateFixedSlots(slots) {
  const seen = new Set();
  const dup = [];
  for (const s of slots) {
    if (s === 'extra') continue;
    if (seen.has(s) && !dup.includes(s)) dup.push(s);
    seen.add(s);
  }
  return dup;
}
