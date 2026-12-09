// 운행 상세의 사진 구역: 인수/인계 칸, 촬영·선택, 크게 보기, 교체·삭제, 원본 휴대폰에 저장.
import { h, toast, confirmBox, chooseBox } from '../ui.js';
import { STAGE_LABELS, SLOT_LABELS, FIXED_SLOTS, photoFileName, stampLines, slotLabel } from '../core/names.js';
import { assignBatch, duplicateFixedSlots, emptyFixedSlots, splitPhotos } from '../core/slots.js';
import { openCamera } from './camera.js';
import { putPhoto, listPhotos, deletePhoto, putOriginal, listOriginals, deleteOriginals } from '../db.js';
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
  let pendingIds = new Set(); // 휴대폰에 아직 저장하지 않은 원본이 있는 사진 id
  const freeUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  const urlOf = (p) => { const u = URL.createObjectURL(p.blob); urls.push(u); return u; };
  const labelOf = slotLabel;

  // 사진 한 장 저장 (칸별·연속 촬영·한 번에 올리기 공통).
  // 반환: { ok }. 오류는 토스트로 알린다. 다시 그리기는 호출한 쪽이 한다.
  async function savePhoto({ stage, slot, source, file, replace = null, ms = Date.now() }) {
    const extraIndex = slot === 'extra'
      ? replace?.extraIndex ?? Math.max(0, ...photos.filter((p) => p.stage === stage && p.slot === 'extra').map((p) => p.extraIndex || 0)) + 1
      : undefined;
    const meta = { stage, slot, source };
    const id = crypto.randomUUID();
    const originalFileName = photoFileName(trip, meta, ms, extraIndex);
    const result = { ok: false };

    // 카메라 원본은 사본을 만들기 전에 앱 안에 먼저 보관한다(나중에 [휴대폰에 저장]으로 한꺼번에 내려받음).
    // 사본 만들기가 실패해도 원본은 남는다. 보관이 안 되면(공간 부족 등) 그 자리에서 바로 내려받는다.
    let originalKept = false;
    if (source === 'camera') {
      try {
        await putOriginal({ id, tripId: trip.id, fileName: originalFileName, blob: file, createdAt: ms });
        originalKept = true;
      } catch (e) {
        try { downloadBlob(file, originalFileName); originalKept = true; toast(`원본을 앱에 보관하지 못해 바로 내려받았습니다 (${e.message})`, 'error'); }
        catch (e2) { toast(`원본 저장 실패: ${e2.message}`, 'error'); }
      }
    }
    let blob;
    try {
      blob = await makeStampedCopy(file, stampLines(trip, meta, ms, extraIndex));
    } catch (e) {
      toast(originalKept ? `${e.message} (원본은 남아 있습니다)` : e.message, 'error');
      return result;
    }
    try {
      const rec = await putPhoto({ id, tripId: trip.id, stage, slot, extraIndex, source, blob, originalFileName, savedAt: ms });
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
    toast(source === 'camera' ? '사진 저장됨 (원본은 앱에 보관 중)' : '사진 저장됨');
    await draw();
  }

  // 저장 전 확인 화면: 사진마다 칸을 고른다. 저장을 누르면 true.
  function reviewBatch(stage, rows) {
    return new Promise((resolve) => {
      const thumbs = [];
      const occupied = new Set(photos.filter((p) => p.stage === stage && p.slot !== 'extra').map((p) => p.slot));
      const unsavedOriginal = new Set(photos.filter((p) => p.stage === stage && p.slot !== 'extra' && pendingIds.has(p.id)).map((p) => p.slot));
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
          FIXED_SLOTS.map((s) => h('option', { value: s, selected: row.slot === s },
            !occupied.has(s) ? SLOT_LABELS[s] : unsavedOriginal.has(s) ? `${SLOT_LABELS[s]} (교체, 휴대폰 미저장 원본 지워짐)` : `${SLOT_LABELS[s]} (교체)`)),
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
    let saved = 0, failed = 0;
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
        if (r.ok) saved++; else failed++;
      },
    });
    if (saved || failed) toast(failed ? `${saved}장 저장, ${failed}장 실패` : `${saved}장 저장. 다 찍은 뒤 [휴대폰에 저장]을 누르세요`, failed ? 'error' : 'info');
    await draw();
  }

  const burstOnce = exclusive(burst);
  const batchOnce = exclusive(batchUpload);

  // 앱에 보관 중인 원본을 한꺼번에 다운로드 폴더로 내려받는다.
  // 크롬이 다운로드를 막으면 파일이 조용히 안 생기므로, 사용자가 확인한 뒤에만 앱 안 원본을 지운다.
  let saving = false;
  async function saveToPhone() {
    if (saving) return;
    saving = true;
    try {
      const list = await listOriginals(trip.id);
      if (!list.length) { toast('휴대폰에 저장할 원본이 없습니다'); return; }
      const progress = h('div', { class: 'toast', role: 'status' });
      document.getElementById('toast').append(progress);
      for (const [i, o] of list.entries()) {
        progress.textContent = `${i + 1}/${list.length} 내려받는 중`;
        try { downloadBlob(o.blob, o.fileName); } catch (e) { toast(`${o.fileName}: ${e.message}`, 'error'); }
        await sleep(400);
      }
      progress.remove();
      // 크롬이 첫 파일만 받고 나머지를 막는 경우가 있어 마지막 파일 이름으로 확인받는다.
      const last = list[list.length - 1].fileName;
      const ans = await chooseBox(`휴대폰 다운로드(Download) 폴더에 사진 ${list.length}장이 모두 들어왔나요? 마지막 파일 "${last}"이 있는지 확인해 주세요.`, [
        { label: '들어왔어요 (앱 안 원본 비우기)', value: 'yes', class: 'primary' },
        { label: '안 보여요', value: 'no' },
      ]);
      if (ans === 'yes') {
        await deleteOriginals(list.map((o) => o.id));
        toast(`원본 ${list.length}장을 휴대폰에 저장했습니다`);
      } else if (ans === 'no') {
        await confirmBox('원본은 앱 안에 그대로 있습니다. 크롬 메뉴(⋮) → 설정 → 사이트 설정 → 자동 다운로드에서 이 앱 주소를 허용한 뒤 [휴대폰에 저장]을 다시 눌러 주세요.', '알겠어요');
      }
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      saving = false;
      await draw();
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
        h('button', { onclick: async () => {
          if (pendingIds.has(p.id) && !(await confirmBox('이 사진의 원본은 아직 휴대폰에 저장하지 않았습니다. 교체하면 원본도 지워집니다. 교체할까요?', '교체', true))) return;
          close(); addPhoto(p.stage, p.slot, p);
        } }, '교체'),
        h('button', { class: 'danger', onclick: async () => {
          const note = pendingIds.has(p.id) ? '아직 휴대폰에 저장하지 않은 원본도 함께 지워집니다.' : '다운로드 폴더에 저장한 원본은 남습니다.';
          if (!(await confirmBox(`${STAGE_LABELS[p.stage]} ${labelOf(p)} 사진을 삭제할까요? ${note}`, '삭제', true))) return;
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
    toast(`글자 찍힌 사본 ${photos.length}장을 내려받았습니다`);
  }

  function slotButton(stage, slot, p, label) {
    return h('button', { class: `slot${p ? ' filled' : ''}`, onclick: () => openSlot(stage, slot, p), 'data-stage': stage, 'data-slot': slot },
      p ? h('img', { src: urlOf(p), alt: label }) : label,
      p ? h('span', { class: 'cap' }, label) : null,
      p && p.source === 'gallery' ? h('span', { class: 'gal' }, '갤러리') : null);
  }

  async function draw() {
    freeUrls();
    const [list, originals] = await Promise.all([listPhotos(trip.id), listOriginals(trip.id)]);
    photos = list;
    pendingIds = new Set(originals.map((o) => o.id));
    const sections = ['pickup', 'dropoff'].map((stage) => {
      const split = splitPhotos(photos.filter((p) => p.stage === stage));
      const fixed = FIXED_SLOTS.map((slot) => [slot, split.fixed.get(slot)]);
      const filled = split.fixed.size;
      const extras = split.extras;
      return h('div', { class: 'card' },
        h('h2', { style: 'margin-top:0' }, `${STAGE_LABELS[stage]} 사진 `, h('span', { class: filled === FIXED_SLOTS.length ? '' : 'small' }, `${filled}/${FIXED_SLOTS.length}`)),
        h('div', { class: 'btns', style: 'margin-bottom:10px' },
          h('button', { class: 'primary', 'data-action': `burst-${stage}`, onclick: () => burstOnce(stage) }, '연속 촬영'),
          h('button', { 'data-action': `batch-${stage}`, onclick: () => batchOnce(stage) }, '한 번에 올리기')),
        h('div', { class: 'photos' },
          fixed.map(([slot, p]) => slotButton(stage, slot, p, SLOT_LABELS[slot])),
          extras.map((p) => slotButton(stage, p.slot, p, labelOf(p))),
          h('button', { class: 'slot', onclick: () => addPhoto(stage, 'extra', null), 'data-stage': stage, 'data-slot': 'extra-add' }, '+ 추가 사진')));
    });
    const saveBox = originals.length
      ? h('div', { class: 'card' },
          h('button', { class: 'primary block', 'data-action': 'save-originals', onclick: saveToPhone }, `휴대폰에 저장 (원본 ${originals.length}장)`),
          h('div', { class: 'small' }, '카메라 원본은 앱 안에 잠시 보관 중입니다. 다 찍은 뒤 눌러 주세요.'))
      : null;
    container.replaceChildren(...(saveBox ? [saveBox] : []), ...sections,
      h('button', { class: 'block', onclick: saveAll }, `글자 찍힌 사본 저장 (${photos.length}장)`));
  }

  draw();
  return freeUrls;
}
