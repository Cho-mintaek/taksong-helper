// 운행 상세의 사진 구역: 인수/인계 칸, 촬영·선택, 크게 보기, 교체·삭제, 모두 저장.
import { h, toast, confirmBox, chooseBox } from '../ui.js';
import { STAGE_LABELS, SLOT_LABELS, FIXED_SLOTS, photoFileName, stampLines } from '../core/names.js';
import { putPhoto, listPhotos, deletePhoto } from '../db.js';
import { makeStampedCopy, downloadBlob } from '../photo.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 사진 파일 하나 고르기. source가 camera면 카메라를 바로 연다. 취소하면 null.
function pickFile(source) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*', class: 'photo-input', style: 'display:none' });
    if (source === 'camera') input.setAttribute('capture', 'environment');
    const done = (f) => { input.remove(); resolve(f); };
    input.addEventListener('change', () => done(input.files[0] || null));
    input.addEventListener('cancel', () => done(null));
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

  async function addPhoto(stage, slot, replace) {
    const source = await chooseBox(`${STAGE_LABELS[stage]} · ${replace ? labelOf(replace) : SLOT_LABELS[slot]} 사진`, [
      { label: '카메라로 촬영', value: 'camera', class: 'primary' },
      { label: '갤러리에서 선택', value: 'gallery' },
    ]);
    if (!source) return;
    const file = await pickFile(source);
    if (!file) return;

    const ms = Date.now();
    const extraIndex = slot === 'extra'
      ? replace?.extraIndex ?? Math.max(0, ...photos.filter((p) => p.stage === stage && p.slot === 'extra').map((p) => p.extraIndex || 0)) + 1
      : undefined;
    const meta = { stage, slot, source };
    let blob;
    try {
      blob = await makeStampedCopy(file, stampLines(trip, meta, ms, extraIndex));
    } catch (e) { toast(e.message, 'error'); return; }

    const originalFileName = photoFileName(trip, meta, ms, extraIndex);
    if (source === 'camera') {
      try { downloadBlob(file, originalFileName); } catch (e) { toast(`원본 저장 실패: ${e.message}`, 'error'); }
    }
    try {
      await putPhoto({ id: crypto.randomUUID(), tripId: trip.id, stage, slot, extraIndex, source, blob, originalFileName, savedAt: ms });
      if (replace) await deletePhoto(replace.id);
    } catch (e) { toast(e.message, 'error'); return; }
    toast(source === 'camera' ? '사진 저장됨 (원본은 다운로드 폴더)' : '사진 저장됨');
    await draw();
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
