// 공통 UI 도구: 요소 만들기, 토스트, 확인창.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(msg, kind = 'info') {
  const box = document.getElementById('toast');
  const t = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, msg);
  box.append(t);
  setTimeout(() => t.remove(), kind === 'error' ? 6000 : 2500);
}

// window.confirm 대신 쓰는 확인창. 확인이면 true.
export function confirmBox(msg, okLabel = '확인', danger = false) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(false); } },
      h('div', { class: 'modal' },
        h('p', {}, msg),
        h('div', { class: 'btns' },
          h('button', { onclick: () => close(false) }, '취소'),
          h('button', { class: danger ? 'primary danger' : 'primary', onclick: () => close(true) }, okLabel))));
    document.body.append(back);
  });
}

// 하단 시트로 고르기. 고른 항목의 value, 닫으면 null.
export function chooseBox(title, options) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const back = h('div', { class: 'modal-back', onclick: (e) => { if (e.target === back) close(null); } },
      h('div', { class: 'modal' },
        h('p', {}, h('b', {}, title)),
        options.map((o) => h('button', { class: `block ${o.class || ''}`, onclick: () => close(o.value) }, o.label)),
        h('button', { class: 'block', onclick: () => close(null) }, '닫기')));
    document.body.append(back);
  });
}
