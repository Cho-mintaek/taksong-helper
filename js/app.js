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

route();
