// 화면 라벨, 파일 이름, 사진에 찍는 글자 (순수 함수).

export const STAGE_LABELS = { pickup: '인수', dropoff: '인계' };
export const SLOT_LABELS = { front: '앞', rear: '뒤', left: '왼쪽', right: '오른쪽', dash: '계기판', wheel: '휠', extra: '추가' };
export const FIXED_SLOTS = ['front', 'rear', 'left', 'right', 'dash', 'wheel'];
export const STATUS_LABELS = { assigned: '배차', picked: '인수 완료', delivered: '인계 완료', canceled: '취소' };

const pad = (n) => String(n).padStart(2, '0');

function parts(ms) {
  const d = new Date(ms);
  return { y: d.getFullYear(), m: pad(d.getMonth() + 1), d: pad(d.getDate()), h: pad(d.getHours()), mi: pad(d.getMinutes()) };
}

export function formatStamp(ms) {
  const p = parts(ms);
  return `${p.y}${p.m}${p.d}_${p.h}${p.mi}`;
}

export function formatDateTime(ms) {
  const p = parts(ms);
  return `${p.y}-${p.m}-${p.d} ${p.h}:${p.mi}`;
}

export function formatDateKey(ms) {
  const p = parts(ms);
  return `${p.y}-${p.m}-${p.d}`;
}

export function safePlate(plate) {
  const s = String(plate ?? '').replace(/[\s/\\:*?"<>|]/g, '');
  return s || '번호미상';
}

function slotName(slot, extraIndex) {
  return slot === 'extra' ? `추가${extraIndex ?? ''}` : SLOT_LABELS[slot];
}

export function photoFileName(trip, photo, ms, extraIndex) {
  return `탁송_${formatStamp(ms)}_${safePlate(trip.plate)}_${STAGE_LABELS[photo.stage]}_${slotName(photo.slot, extraIndex)}.jpg`;
}

export function stampLines(trip, photo, ms, extraIndex) {
  const lines = [formatDateTime(ms), `${safePlate(trip.plate)} · ${STAGE_LABELS[photo.stage]} · ${slotName(photo.slot, extraIndex)}`];
  if (photo.source === 'gallery') lines.push('갤러리');
  return lines;
}

export function formatWon(n) {
  return `${Math.round(n).toLocaleString('ko-KR')}원`;
}

export function formatMinutes(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h && m) return `${h}시간 ${m}분`;
  if (h) return `${h}시간`;
  return `${m}분`;
}
