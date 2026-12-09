// 운행 화면. 새 운행은 '운행 정보 입력'부터, 그다음 상세(요약, 상태, 사진, 정보, 금액).
import { h, toast, confirmBox } from '../ui.js';
import { calcCall, toNum } from '../core/calc.js';
import { formatWon, formatMinutes, formatDateTime, STATUS_LABELS } from '../core/names.js';
import { getSettings, getTrip, putTrip, deleteTrip, listOriginals } from '../db.js';
import { navigate } from '../app.js';
import { mountPhotos } from './photos.js';

const TEXT_FIELDS = [
  ['from', '출발지', 'text'],
  ['to', '도착지', 'text'],
  ['plate', '차량번호', 'text'],
  ['carModel', '차종', 'text'],
  ['customerPhone', '고객 연락처', 'tel'],
];
const NUM_FIELDS = [
  ['fare', '요금', '원'],
  ['toPickupMin', '픽업까지 시간', '분'],
  ['toPickupCost', '픽업까지 비용', '원'],
  ['driveMin', '운행 시간', '분'],
  ['returnMin', '복귀 시간', '분'],
  ['returnCost', '복귀 비용', '원'],
  ['extraCost', '기타 비용', '원'],
];

export async function render(root, [id]) {
  const [settings, trip] = await Promise.all([getSettings(), getTrip(id)]);
  if (!trip || trip.deletedAt) {
    root.append(h('div', { class: 'card' }, '운행을 찾을 수 없습니다.'), h('button', { class: 'block', onclick: () => navigate('#/trips') }, '목록으로'));
    return;
  }

  // 입력은 300ms 모아서 저장한다. 화면을 떠날 때 남은 저장을 바로 한다.
  let timer = null;
  const save = async () => {
    clearTimeout(timer); timer = null;
    try { await putTrip(trip); } catch (e) { toast(e.message, 'error'); }
  };
  const saveSoon = () => { clearTimeout(timer); timer = setTimeout(save, 300); };

  const summary = h('div', { class: 'card result' });
  const drawSummary = () => {
    const r = calcCall(trip, { commissionRate: trip.commissionRate, perCallFee: trip.perCallFee, applyTax: trip.applyTax, targetHourly: settings.targetHourly });
    summary.className = `card v-${r.verdict}`;
    summary.replaceChildren(
      h('div', { class: 'grid', style: 'display:grid;grid-template-columns:1fr auto;gap:2px 12px' },
        h('span', {}, '순수익'), h('b', { class: 'big', style: 'font-size:26px' }, formatWon(r.net)),
        h('span', {}, '시간당'), h('b', {}, r.verdict === 'none' ? '-' : formatWon(r.hourly)),
        h('span', {}, '총 시간'), h('b', {}, formatMinutes(r.totalMin))),
      h('div', { class: 'small' }, `수수료 ${trip.commissionRate}%${toNum(trip.perCallFee) ? ` + ${formatWon(toNum(trip.perCallFee))}` : ''} · 세금 ${trip.applyTax ? '3.3%' : '없음'} (운행 만들 때 설정)`));
  };

  const textInputs = TEXT_FIELDS.map(([key, label, type]) => h('label', { class: 'field' }, h('span', {}, label),
    h('input', { type, value: trip[key] ?? '', autocomplete: 'off', oninput: (e) => { trip[key] = e.target.value; saveSoon(); } })));
  const memo = h('label', { class: 'field' }, h('span', {}, '메모'),
    h('textarea', { value: trip.memo ?? '', oninput: (e) => { trip.memo = e.target.value; saveSoon(); } }));
  const numInputs = NUM_FIELDS.map(([key, label, unit]) => h('div', { class: 'row' }, h('label', {}, label),
    h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: trip[key] ?? '',
      oninput: (e) => { trip[key] = e.target.value === '' ? '' : toNum(e.target.value); drawSummary(); saveSoon(); } }),
    h('span', { class: 'unit' }, unit)));

  const statusBox = h('div', { class: 'card' });
  const setStatus = async (status) => {
    if (status === 'canceled' && !(await confirmBox('이 운행을 취소로 표시할까요?', '취소로 표시', true))) return;
    trip.status = status;
    if (status === 'picked' && !trip.pickedAt) trip.pickedAt = Date.now();
    if (status === 'delivered') { trip.pickedAt = trip.pickedAt || Date.now(); trip.deliveredAt = trip.deliveredAt || Date.now(); }
    await save();
    drawStatus();
  };
  const drawStatus = () => {
    const isCanceled = trip.status === 'canceled';
    statusBox.replaceChildren(
      h('div', { class: 'top', style: 'display:flex;justify-content:space-between' }, h('b', {}, '상태'), h('span', { class: `badge ${trip.status}` }, STATUS_LABELS[trip.status])),
      h('div', { class: 'small' }, `인수: ${trip.pickedAt ? formatDateTime(trip.pickedAt) : '-'} · 인계: ${trip.deliveredAt ? formatDateTime(trip.deliveredAt) : '-'}`),
      isCanceled
        ? h('button', { class: 'block', onclick: () => setStatus(trip.deliveredAt ? 'delivered' : trip.pickedAt ? 'picked' : 'assigned') }, '취소 해제')
        : h('div', { class: 'btns', style: 'margin-top:8px' },
            h('button', { class: trip.status === 'assigned' ? 'primary' : '', disabled: trip.status !== 'assigned', onclick: () => setStatus('picked') }, '인수 완료'),
            h('button', { class: trip.status === 'picked' ? 'primary' : '', disabled: trip.status === 'delivered', onclick: () => setStatus('delivered') }, '인계 완료'),
            h('button', { class: 'danger', onclick: () => setStatus('canceled') }, '취소')));
  };

  const remove = async () => {
    const pending = (await listOriginals(trip.id)).length;
    const note = pending ? `휴대폰에 아직 저장하지 않은 원본 ${pending}장도 함께 지워집니다.` : '다운로드 폴더에 저장한 원본 사진은 남습니다.';
    if (!(await confirmBox(`이 운행과 사진을 모두 삭제할까요? ${note}`, '삭제', true))) return;
    if (!(await confirmBox('정말 삭제할까요? 앱 안에서는 되돌릴 수 없습니다.', '삭제', true))) return;
    clearTimeout(timer); timer = null;
    await deleteTrip(trip.id);
    toast('운행을 삭제했습니다');
    navigate('#/trips');
  };

  // 새 운행: 운행 정보부터 입력한다. 사진 파일 이름과 사진 글자에 차량번호가 들어가기 때문.
  if (trip.infoDone === false) {
    const next = async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      if (!String(trip.plate ?? '').trim()
        && !(await confirmBox("차량번호가 없으면 사진 파일 이름과 사진 글자에 '번호미상'으로 들어갑니다. 그래도 사진으로 넘어갈까요?", '넘어가기'))) return;
      btn.disabled = true;
      trip.infoDone = true;
      await save();
      navigate(`#/trip/${trip.id}`);
    };
    root.append(
      h('div', { style: 'display:flex;align-items:center;gap:8px' },
        h('button', { onclick: () => navigate('#/trips') }, '← 목록'),
        h('h1', { style: 'margin:0' }, '운행 정보 입력')),
      h('div', { class: 'card' }, textInputs, memo),
      h('h2', {}, '금액'),
      h('div', { class: 'card' }, numInputs),
      summary,
      h('button', { class: 'primary block', 'data-action': 'info-next', onclick: next }, '다음: 사진 찍기'),
      h('button', { class: 'danger block', onclick: remove }, '운행 삭제'),
    );
    drawSummary();
    return () => { if (timer) save(); };
  }

  const photoArea = h('div', { id: 'photo-area' });

  root.append(
    h('div', { style: 'display:flex;align-items:center;gap:8px' },
      h('button', { onclick: () => navigate('#/trips') }, '← 목록'),
      h('h1', { style: 'margin:0' }, '운행 상세')),
    summary,
    statusBox,
    photoArea,
    h('h2', {}, '운행 정보'),
    h('div', { class: 'card' }, textInputs, memo),
    h('h2', {}, '금액'),
    h('div', { class: 'card' }, numInputs),
    h('button', { class: 'danger block', onclick: remove }, '운행 삭제'),
  );
  drawSummary();
  drawStatus();
  const freePhotos = mountPhotos(photoArea, trip);

  return () => { if (timer) save(); freePhotos(); };
}
