// 운행 상세의 사진 구역: 인수/인계 칸, 촬영·선택, 크게 보기, 교체·삭제, 모두 저장.
import { h, toast, confirmBox, chooseBox } from '../ui.js';
import { STAGE_LABELS, SLOT_LABELS, FIXED_SLOTS, photoFileName, stampLines } from '../core/names.js';
import { assignBatch, duplicateFixedSlots, emptyFixedSlots } from '../core/slots.js';
import { openCamera } from './camera.js';
import { putPhoto, listPhotos, deletePhoto } from '../db.js';
import { makeStampedCopy, downloadBlob } from '../photo.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 사진 파일 고르기. source가 camera면 카메라를 바로 연다. multiple이면 배열, 아니면 한 장(취소하면 null).
function pickFile(source, multiple = false) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'photo-input', style: 'display:none', multiple });
    if (source === 'camera') input.setAttribute('capture', 'environment');
    const done = (files) => { input.remove(); resolve(multiple ? files : files[0] || null); };
    input.addEventListener('change', () => done([...input.files]));
    input.addEventListener('cancel', () => done([]));
    document.body.append(input);
    input.click();
  });
}

export function mountPhotos(container, trip) {
  let urls = [];
  let photos = [];
  const freeUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  const urlOf = (p) => { const u = URL.createObjectURL(p.blob); urls.push(u); return u; };
  const extraLabel = (p) => `추가${p.extraIndex ?? ''}`;
  const labelOf = (p) => (p.slot === 'extra' ? extraLabel(p) : SLOT_LABELS[p.slot]);

  // 사진 한 장 저장 (칸별·연속 촬영·한 번에 올리기 공통).
  // 반환: { ok, originalRequested, originalFileName }. 오류는 토스트로 알린다. 다시 그리기는 호출한 쪽이 한다.
  async function savePhoto({ stage, slot, source, file, replace = null, ms = Date.now() }) {
    const extraIndex = slot === 'extra'
      ? replace?.extraIndex ?? Math.max(0, ...photos.filter((p) => p.stage === stage && p.slot === 'extra').map((p) => p.extraIndex || 0)) + 1
      : undefined;
    const meta = { stage, slot, source };
    const originalFileName = photoFileName(trip, meta, ms, extraIndex);
    const result = { ok: false, originalRequested: false, originalFileName };

    // 카메라 원본은 앱 사본을 만들기 전에 먼저 내려받는다. 사본 만들기가 실패해도 원본은 남는다.
    if (source === 'camera') {
      try { downloadBlob(file, originalFileName); result.originalRequested = true; } catch (e) { toast(`원본 저장 실패: ${e.message}`, 'error'); }
    }
    let blob;
    try {
      blob = await makeStampedCopy(file, stampLines(trip, meta, ms, extraIndex));
    } catch (e) {
      toast(result.originalRequested ? `${e.message} (원본은 다운로드 폴더에 저장 요청됨)` : e.message, 'error');
      return result;
    }
    try {
      const rec = await putPhoto({ id: crypto.randomUUID(), tripId: trip.id, stage, slot, extraIndex, source, blob, originalFileName, savedAt: ms });
      if (replace) await deletePhoto(replace.id);
      photos = photos.filter((p) => p !== replace).concat(rec);
    } catch (e) { toast(e.message, 'error'); return result; }
    result.ok = true;
    return result;
  }

  async function addPhoto(stage, slot, replace) {
    const source = await chooseBox(`${STAGE_LABELS[stage]} · ${replace ? labelOf(replace) : SLOT_LABELS[slot]} 사진`, [
      { label: '카메라로 촬영', value: 'camera', class: 'primary' },
      { label: '갤러리에서 선택', value: 'gallery' },
    ]);
    if (!source) return;
    const file = await pickFile(source);
    if (!file) return;
    const r = await savePhoto({ stage, slot, source, file, replace });
    if (!r.ok) return;
    toast(r.originalRequested ? '사진 저장됨 (원본 다운로드 요청됨)' : '사진 저장됨');
    await draw();
    if (r.originalRequested) await checkDownloadOnce(r.originalFileName);
  }

  // 저장 전 확인 화면: 사진마다 칸을 고른다. 저장을 누르면 true.
  function reviewBatch(stage, rows) {
    return new Promise((resolve) => {
      const thumbs = [];
      const occupied = new Set(photos.filter((p) => p.stage === stage && p.slot !== 'extra').map((p) => p.slot));
      const warn = h('div', { class: 'warn-text' });
      const saveBtn = h('button', { class: 'primary', onclick: () => close(true) }, `${rows.length}장 저장`);
      const check = () => {
        const dup = duplicateFixedSlots(rows.map((r) => r.slot));
        saveBtn.disabled = dup.length > 0;
        warn.textContent = dup.length ? `같은 칸을 두 장이 골랐습니다: ${dup.map((s) => SLOT_LABELS[s]).join(', ')}` : '';
      };
      const list = rows.map((row, i) => {
        const u = URL.createObjectURL(row.file); thumbs.push(u);
        const select = h('select', { 'data-row': i, onchange: (e) => { row.slot = e.target.value; check(); } },
          FIXED_SLOTS.map((s) => h('option', { value: s, selected: row.slot === s }, occupied.has(s) ? `${SLOT_LABELS[s]} (교체)` : SLOT_LABELS[s])),
          h('option', { value: 'extra', selected: row.slot === 'extra' }, '추가'));
        return h('div', { class: 'batch-row' }, h('img', { src: u, alt: `${i + 1}번째 사진` }), h('span', {}, `${i + 1}`), select);
      });
      const close = (v) => { thumbs.forEach((u) => URL.revokeObjectURL(u)); back.remove(); resolve(v); };
      const back = h('div', { class: 'modal-back' },
        h('div', { class: 'modal' },
          h('p', {}, h('b', {}, `${STAGE_LABELS[stage]} 사진 ${rows.length}장: 칸 확인`)),
          h('p', { class: 'small' }, '찍은 시각 순서로 빈 칸에 넣었습니다. 틀린 칸은 바꿔 주세요. 저장하면 사진에 칸 이름이 찍힙니다.'),
          list, warn,
          h('div', { class: 'btns' }, h('button', { onclick: () => close(false) }, '취소'), saveBtn)));
      document.body.append(back);
      check();
    });
  }

  // 연속 촬영·한 번에 올리기는 한 번에 하나만 (두 번 눌러 카메라가 두 개 열리거나 칸이 겹치는 것을 막음).
  let busy = false;
  const exclusive = (fn) => async (stage) => {
    if (busy) return;
    busy = true;
    try { await fn(stage); } finally { busy = false; }
  };

  async function batchUpload(stage) {
    const files = await pickFile('gallery', true);
    if (!files.length) return;
    const { order, slots } = assignBatch(files, photos.filter((p) => p.stage === stage));
    const rows = order.map((idx, i) => ({ file: files[idx], slot: slots[i] }));
    if (!(await reviewBatch(stage, rows))) return;

    const progress = h('div', { class: 'toast', role: 'status' });
    document.getElementById('toast').append(progress);
    let saved = 0, failed = 0;
    for (const [i, row] of rows.entries()) {
      progress.textContent = `${i + 1}/${rows.length} 저장 중`;
      const replace = row.slot === 'extra' ? null : photos.find((p) => p.stage === stage && p.slot === row.slot) || null;
      const r = await savePhoto({ stage, slot: row.slot, source: 'gallery', file: row.file, replace });
      if (r.ok) saved++; else failed++;
    }
    progress.remove();
    toast(failed ? `${saved}장 저장, ${failed}장 실패` : `${saved}장 저장`, failed ? 'error' : 'info');
    await draw();
  }

  // 연속 촬영: 빈 고정 칸을 차례로 안내하고, 다 찍으면 추가 사진으로 넘어간다.
  async function burst(stage) {
    const queue = emptyFixedSlots(photos.filter((p) => p.stage === stage));
    const total = queue.length;
    let saved = 0, failed = 0, lastOk = null;
    await openCamera({
      nextLabel: () => (queue.length
        ? `${STAGE_LABELS[stage]} · ${SLOT_LABELS[queue[0]]} (${total - queue.length + 1}/${total})`
        : `${STAGE_LABELS[stage]} · 추가 사진`),
      onShutter: () => queue.shift() ?? 'extra',
      onSkip: () => { queue.shift(); },
      onShot: async (blob, slot, ms) => {
        if (!blob) { failed++; return; } // 찍기 실패 (오류는 카메라 화면이 알림)
        const file = new File([blob], 'camera.jpg', { type: 'image/jpeg' });
        const r = await savePhoto({ stage, slot, source: 'camera', file, ms });
        if (r.ok) { saved++; lastOk = r; } else failed++;
      },
    });
    if (saved || failed) toast(failed ? `${saved}장 저장, ${failed}장 실패` : `${saved}장 저장 (원본 다운로드 요청됨)`, failed ? 'error' : 'info');
    await draw();
    // 확인 질문은 기다리지 않는다(질문이 떠 있는 동안 다른 버튼이 막히지 않게).
    if (lastOk?.originalRequested) checkDownloadOnce(lastOk.originalFileName);
  }

  const burstOnce = exclusive(burst);
  const batchOnce = exclusive(batchUpload);

  // 크롬이 자동 다운로드를 막으면 원본이 조용히 사라진다. 처음 한 번은 사용자에게 확인받는다.
  async function checkDownloadOnce(fileName) {
    if (localStorage.getItem('downloadChecked')) return;
    const ans = await chooseBox(`다운로드(Download) 폴더에 방금 찍은 원본 사진이 생겼는지 확인해 주세요. 파일 이름: ${fileName}`, [
      { label: '파일이 있어요', value: 'yes', class: 'primary' },
      { label: '파일이 없어요', value: 'no' },
    ]);
    if (ans === 'yes') { localStorage.setItem('downloadChecked', '1'); return; }
    if (ans === 'no') {
      await confirmBox('크롬이 다운로드를 막았을 수 있습니다. 크롬 메뉴(⋮) → 설정 → 사이트 설정 → 자동 다운로드에서 이 앱 주소를 허용한 뒤, 사진을 다시 찍어 확인해 주세요.', '알겠어요');
    }
  }

  async function openSlot(stage, slot, existing) {
    if (existing) return view(existing);
    return addPhoto(stage, slot, null);
  }

  function view(p) {
    const u = urlOf(p);
    const close = () => back.remove();
    const back = h('div', { class: 'viewer' },
      h('img', { src: u, alt: `${STAGE_LABELS[p.stage]} ${labelOf(p)}` }),
      h('div', { class: 'btns' },
        h('button', { onclick: () => { close(); addPhoto(p.stage, p.slot, p); } }, '교체'),
        h('button', { class: 'danger', onclick: async () => {
          if (!(await confirmBox(`${STAGE_LABELS[p.stage]} ${labelOf(p)} 사진을 삭제할까요? 다운로드 폴더의 원본은 남습니다.`, '삭제', true))) return;
          close();
          try { await deletePhoto(p.id); } catch (e) { toast(e.message, 'error'); }
          await draw();
        } }, '삭제'),
        h('button', { onclick: close }, '닫기')));
    document.body.append(back);
  }

  async function saveAll() {
    if (!photos.length) { toast('저장할 사진이 없습니다'); return; }
    for (const p of photos) {
      downloadBlob(p.blob, p.originalFileName.replace(/\.jpg$/, '_기록.jpg'));
      await sleep(300);
    }
    toast(`사진 ${photos.length}장을 다운로드 폴더에 저장했습니다`);
  }

  function slotButton(stage, slot, p, label) {
    return h('button', { class: `slot${p ? ' filled' : ''}`, onclick: () => openSlot(stage, slot, p), 'data-stage': stage, 'data-slot': slot },
      p ? h('img', { src: urlOf(p), alt: label }) : label,
      p ? h('span', { class: 'cap' }, label) : null,
      p && p.source === 'gallery' ? h('span', { class: 'gal' }, '갤러리') : null);
  }

  async function draw() {
    freeUrls();
    photos = await listPhotos(trip.id);
    const sections = ['pickup', 'dropoff'].map((stage) => {
      const mine = photos.filter((p) => p.stage === stage);
      const fixed = FIXED_SLOTS.map((slot) => [slot, mine.find((p) => p.slot === slot)]);
      const filled = fixed.filter(([, p]) => p).length;
      const extras = mine.filter((p) => p.slot === 'extra');
      return h('div', { class: 'card' },
        h('h2', { style: 'margin-top:0' }, `${STAGE_LABELS[stage]} 사진 `, h('span', { class: filled === 6 ? '' : 'small' }, `${filled}/6`)),
        h('div', { class: 'btns', style: 'margin-bottom:10px' },
          h('button', { class: 'primary', 'data-action': `burst-${stage}`, onclick: () => burstOnce(stage) }, '연속 촬영'),
          h('button', { 'data-action': `batch-${stage}`, onclick: () => batchOnce(stage) }, '한 번에 올리기')),
        h('div', { class: 'photos' },
          fixed.map(([slot, p]) => slotButton(stage, slot, p, SLOT_LABELS[slot])),
          extras.map((p) => slotButton(stage, 'extra', p, extraLabel(p))),
          h('button', { class: 'slot', onclick: () => addPhoto(stage, 'extra', null), 'data-stage': stage, 'data-slot': 'extra-add' }, '+ 추가 사진')));
    });
    container.replaceChildren(...sections,
      h('button', { class: 'block', onclick: saveAll }, `이 운행 사진 모두 저장 (${photos.length}장)`));
  }

  draw();
  return freeUrls;
}
