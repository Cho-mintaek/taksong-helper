// 화면 라벨, 파일 이름, 사진에 찍는 글자 (순수 함수).

export const STAGE_LABELS = { pickup: '인수', dropoff: '인계' };
// 고정 칸: 차 주위를 시계 반대 방향으로 한 바퀴 돌고 마지막에 계기판 (연속 촬영·한 번에 올리기 순서).
export const FIXED_SLOTS = ['front', 'frontLeft', 'leftFront', 'leftRear', 'leftFrontWheel', 'leftRearWheel', 'rearLeft',
  'rear', 'rearRight', 'rightRear', 'rightFront', 'rightRearWheel', 'rightFrontWheel', 'frontRight', 'dash'];
// 라벨은 파일 이름에도 들어가므로 띄어쓰기 없이. left, right, wheel은 예전 칸 사진용.
export const SLOT_LABELS = {
  front: '앞', frontLeft: '좌측앞측면', leftFront: '좌측전면', leftRear: '좌측후면', leftFrontWheel: '좌측앞바퀴휠', leftRearWheel: '좌측뒷바퀴휠', rearLeft: '좌측뒷측면',
  rear: '뒤', rearRight: '우측뒷측면', rightRear: '우측후면', rightFront: '우측전면', rightRearWheel: '우측뒷바퀴휠', rightFrontWheel: '우측앞바퀴휠', frontRight: '우측앞측면',
  dash: '계기판', left: '좌측', right: '우측', wheel: '휠', extra: '추가',
};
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
  return slot === 'extra' ? `추가${extraIndex ?? ''}` : SLOT_LABELS[slot] ?? slot;
}

export function slotLabel(photo) {
  return slotName(photo.slot, photo.extraIndex);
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
