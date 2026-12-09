// 운행 목록 화면: 이번 달 합계, 날짜별 묶음.
import { h } from '../ui.js';
import { calcCall, dayTotal } from '../core/calc.js';
import { formatWon, formatDateKey, STATUS_LABELS } from '../core/names.js';
import { needsBackup } from '../core/backup.js';
import { getSettings, listTrips, newTrip, countOriginalsByTrip } from '../db.js';
import { navigate } from '../app.js';

// 운행에 복사해 둔 수수료 설정으로 계산한다 (설정을 바꿔도 과거 수입이 그대로).
export function tripNet(trip) {
  return calcCall(trip, { commissionRate: trip.commissionRate, perCallFee: trip.perCallFee, applyTax: trip.applyTax, targetHourly: 0 }).net;
}

export async function render(root) {
  const [settings, trips, pending] = await Promise.all([getSettings(), listTrips(), countOriginalsByTrip()]);
  const now = Date.now();
  const monthKey = formatDateKey(now).slice(0, 7);

  const days = new Map();
  for (const t of trips) {
    const key = formatDateKey(t.createdAt);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(t);
  }
  const dayInfo = (list) => {
    const live = list.filter((t) => t.status !== 'canceled');
    return { count: live.length, total: dayTotal(live.map(tripNet), settings.dailyFee) };
  };

  let monthCount = 0, monthTotal = 0;
  for (const [key, list] of days) {
    if (!key.startsWith(monthKey)) continue;
    const d = dayInfo(list);
    monthCount += d.count; monthTotal += d.total;
  }

  root.append(h('h1', {}, '운행 기록'));
  if (needsBackup(settings.lastBackupAt, trips.length, now)) {
    root.append(h('div', { class: 'banner', role: 'button', onclick: () => navigate('#/settings') },
      settings.lastBackupAt ? '마지막 백업 후 7일이 지났습니다. 눌러서 백업하세요.' : '아직 백업한 적이 없습니다. 눌러서 백업하세요.'));
  }
  root.append(
    h('div', { class: 'card' },
      h('div', { class: 'small' }, `이번 달 (${monthKey})`),
      h('div', { class: 'top' }, h('b', { style: 'font-size:26px' }, formatWon(monthTotal)), ' ', h('span', { class: 'small' }, `${monthCount}건 · 하루 관리비 반영`))),
    h('button', { class: 'primary block', onclick: async (e) => { if (e.currentTarget.disabled) return; e.currentTarget.disabled = true; const t = await newTrip({}); navigate(`#/trip/${t.id}`); } }, '+ 새 운행'),
  );

  if (!trips.length) {
    root.append(h('p', { class: 'small' }, '아직 운행 기록이 없습니다.'));
    return;
  }
  for (const [key, list] of days) {
    const d = dayInfo(list);
    root.append(h('div', { class: 'day-head' }, h('span', {}, key), h('span', {}, `${d.count}건 · ${formatWon(d.total)}`)));
    for (const t of list) {
      root.append(h('button', { class: 'list-item', onclick: () => navigate(`#/trip/${t.id}`) },
        h('div', { class: 'top' },
          h('span', {}, `${t.from || '출발지?'} → ${t.to || '도착지?'}`),
          h('span', { class: `badge ${t.status}` }, STATUS_LABELS[t.status])),
        h('div', { class: 'small' }, `${t.plate || '차량번호 없음'} · ${t.status === 'canceled' ? '취소' : formatWon(tripNet(t))}`),
        pending.get(t.id) ? h('div', { class: 'warn-text' }, `원본 ${pending.get(t.id)}장 휴대폰에 미저장`) : null));
    }
  }
}
