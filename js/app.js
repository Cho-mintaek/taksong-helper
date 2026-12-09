// 앱 진입점: 해시 라우터와 하단 탭.
import { h, toast } from './ui.js';

const ROUTES = {
  calc: () => import('./views/calc.js'),
  trips: () => import('./views/trips.js'),
  trip: () => import('./views/trip.js'),
  settings: () => import('./views/settings.js'),
};
const TAB_OF = { calc: 'calc', trips: 'trips', trip: 'trips', settings: 'settings' };

const root = document.getElementById('view');
let cleanup = null;
let renderSeq = 0;

export function navigate(hash) {
  if (location.hash === hash) route(); else location.hash = hash;
}

async function route() {
  const [, name = 'calc', ...params] = (location.hash || '#/calc').slice(1).split('/');
  const view = ROUTES[name] ? name : 'calc';
  document.querySelectorAll('nav.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === TAB_OF[view]));

  // 화면이 바뀌면(뒤로 가기 포함) 떠 있는 창을 닫는다.
  document.querySelectorAll('.modal-back, .viewer').forEach((el) => el.remove());

  const seq = ++renderSeq;
  if (typeof cleanup === 'function') { try { cleanup(); } catch {} }
  cleanup = null;
  try {
    const mod = await ROUTES[view]();
    if (seq !== renderSeq) return;
    root.replaceChildren();
    window.scrollTo(0, 0);
    cleanup = await mod.render(root, params);
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('div', { class: 'card' }, '화면을 열 수 없습니다: ', e.message));
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || String(e.reason), 'error'));

// 브라우저가 공간 부족을 이유로 데이터를 지우지 않게 영구 저장을 요청한다.
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

// 첫 실행 안내.
function onboarding() {
  if (localStorage.getItem('onboarded')) return;
  const back = h('div', { class: 'modal-back' },
    h('div', { class: 'modal' },
      h('h2', { style: 'margin-top:0' }, '처음 쓰시기 전에'),
      h('p', {}, '1. 앱 카메라로 찍은 사진 원본은 찍는 즉시 폰의 다운로드 폴더에 저장됩니다.'),
      h('p', {}, '2. 처음 사진을 찍을 때 크롬이 "여러 파일 다운로드"를 물으면 허용을 눌러 주세요.'),
      h('p', {}, '3. 크롬 데이터를 지우면 앱 안의 기록이 사라집니다. 일주일에 한 번 설정에서 백업하세요.'),
      h('button', { class: 'primary block', onclick: () => { localStorage.setItem('onboarded', '1'); back.remove(); } }, '확인')));
  document.body.append(back);
}

route();
onboarding();

// 오프라인 동작용 서비스 워커.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((e) => console.error(e));
