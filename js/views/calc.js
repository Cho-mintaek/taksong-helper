// 콜 계산기 화면.
import { h } from '../ui.js';
import { calcCall, toNum } from '../core/calc.js';
import { formatWon, formatMinutes } from '../core/names.js';
import { getSettings, newTrip } from '../db.js';
import { navigate } from '../app.js';

const FIELDS = [
  ['fare', '요금', '원'],
  ['toPickupMin', '픽업까지 시간', '분'],
  ['toPickupCost', '픽업까지 비용', '원'],
  ['driveMin', '운행 시간', '분'],
  ['returnMin', '복귀 시간', '분'],
  ['returnCost', '복귀 비용', '원'],
  ['extraCost', '기타 비용', '원'],
];
const KEY = 'calcInput';
const VERDICT_TEXT = { good: '좋음', ok: '보통', bad: '손해', none: '-' };

function loadInput() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; }
}

export async function render(root) {
  const settings = await getSettings();
  const input = loadInput();

  const out = {
    net: h('div', { class: 'big' }), hourly: h('b'), total: h('b'), verdict: h('b'), detail: h('div', { class: 'small' }),
  };
  const card = h('div', { class: 'card result' },
    h('div', { class: 'grid' },
      h('span', {}, '시간당'), out.hourly,
      h('span', {}, '순수익'), out.net,
      h('span', {}, '총 시간'), out.total,
      h('span', {}, '판정'), out.verdict),
    out.detail);

  const update = () => {
    sessionStorage.setItem(KEY, JSON.stringify(input));
    const r = calcCall(input, settings);
    card.className = `card result v-${r.verdict}`;
    out.hourly.textContent = r.verdict === 'none' ? '-' : formatWon(r.hourly);
    out.hourly.className = 'big';
    out.net.textContent = formatWon(r.net);
    out.net.className = '';
    out.total.textContent = formatMinutes(r.totalMin);
    out.verdict.textContent = VERDICT_TEXT[r.verdict];
    out.detail.textContent = `수수료 ${formatWon(r.commission)} · 세금 ${formatWon(r.tax)} · 비용 ${formatWon(r.costs)} · 목표 ${formatWon(settings.targetHourly)}/시간`;
  };

  const inputs = FIELDS.map(([key, label, unit]) => {
    const el = h('input', {
      id: `c-${key}`, type: 'text', inputmode: 'numeric', autocomplete: 'off', value: input[key] ?? '',
      oninput: (e) => { input[key] = e.target.value; update(); },
    });
    return h('div', { class: 'row' }, h('label', { for: `c-${key}` }, label), el, h('span', { class: 'unit' }, unit));
  });

  let starting = false; // 두 번 눌러 운행이 두 개 생기는 것을 막는다
  const start = async () => {
    if (starting) return;
    starting = true;
    const fields = {};
    for (const [key] of FIELDS) fields[key] = input[key] === undefined || input[key] === '' ? '' : toNum(input[key]);
    const trip = await newTrip(fields);
    sessionStorage.removeItem(KEY);
    navigate(`#/trip/${trip.id}`);
  };
  const reset = () => {
    for (const k of Object.keys(input)) delete input[k];
    root.querySelectorAll('input').forEach((i) => { i.value = ''; });
    update();
  };

  root.append(
    h('h1', {}, '콜 계산기'),
    card,
    h('div', { class: 'card' }, inputs),
    h('div', { class: 'btns' },
      h('button', { onclick: reset }, '초기화'),
      h('button', { class: 'primary', onclick: start }, '이 콜로 운행 시작')),
  );
  update();
}
