// 설정 화면: 수수료·목표 시급, 백업 만들기, 백업 불러오기, 저장 공간.
import { h, toast } from '../ui.js';
import { toNum } from '../core/calc.js';
import { formatDateTime, formatStamp } from '../core/names.js';
import { createZipBlob, readZipBlob } from '../core/zip.js';
import { decideMerge } from '../core/merge.js';
import { buildManifest, parseManifest, backupFileName } from '../core/backup.js';
import { getSettings, saveSettings, changedSince, getRaw, putRaw } from '../db.js';
import { downloadBlob } from '../photo.js';

const enc = new TextEncoder();

async function makeBackup(withPhotos) {
  const settings = await getSettings();
  const now = Date.now();
  const since = withPhotos ? settings.lastBackupAt : null;
  const { trips, photos } = await changedSince(since);
  if (!trips.length && !photos.length) { toast('새로 백업할 내용이 없습니다'); return; }

  const manifest = buildManifest({ trips, photos, since, now, settings: { ...settings, lastBackupAt: withPhotos ? now : settings.lastBackupAt } });
  if (!withPhotos) manifest.photos.forEach((p) => { p.file = null; });
  const entries = [{ name: 'backup.json', data: enc.encode(JSON.stringify(manifest)) }];
  if (withPhotos) {
    // 사진 Blob을 그대로 넘긴다. ZIP은 Blob 조각으로 만들어져 사진 전체를 메모리에 올리지 않는다.
    for (const p of photos) {
      if (p.deletedAt || !p.blob) continue;
      entries.push({ name: `photos/${p.id}.jpg`, data: p.blob });
    }
  }
  const zip = await createZipBlob(entries);
  const name = withPhotos ? backupFileName(now) : `탁송기록_${formatStamp(now)}.zip`;
  downloadBlob(zip, name);
  if (withPhotos) await saveSettings({ lastBackupAt: now });
  const photoCount = entries.length - 1;
  toast(`${name} 저장 (운행 ${trips.length}건${withPhotos ? `, 사진 ${photoCount}장` : ''})`);
}

async function restoreFile(file) {
  // ZIP을 통째로 읽지 않고 필요한 조각만 읽는다.
  const entries = await readZipBlob(file);
  const files = new Map(entries.map((e) => [e.name, e.blob]));
  const json = files.get('backup.json');
  if (!json) throw new Error('탁송 도우미 백업 파일이 아닙니다');
  const m = parseManifest(await json.text());
  // 폰에 설정이 없을 때(초기화 후)만 백업의 설정을 가져온다.
  if (m.settings && !(await getRaw('settings', 'main'))) await putRaw('settings', { ...m.settings, key: 'main' });
  let trips = 0, photos = 0;
  for (const t of m.trips) {
    if (decideMerge(await getRaw('trips', t.id), t) === 'skip') continue;
    await putRaw('trips', t); trips++;
  }
  for (const p of m.photos) {
    const { file: path, ...meta } = p;
    let blob = null;
    if (!meta.deletedAt) {
      const data = path && files.get(path);
      if (!data) continue; // 사진 없는 기록 백업: 사진은 건너뛴다
      blob = new Blob([data], { type: 'image/jpeg' }); // 조각을 새 Blob으로 감싸 저장 시 복사되게 한다
    }
    if (decideMerge(await getRaw('photos', meta.id), meta) === 'skip') continue;
    await putRaw('photos', { ...meta, blob }); photos++;
  }
  return { trips, photos };
}

export async function render(root) {
  const settings = await getSettings();

  const numField = (key, label, unit) => h('div', { class: 'row' }, h('label', { for: `s-${key}` }, label),
    h('input', { id: `s-${key}`, type: 'text', inputmode: 'numeric', value: settings[key],
      oninput: async (e) => { try { await saveSettings({ [key]: toNum(e.target.value) }); } catch (err) { toast(err.message, 'error'); } } }),
    h('span', { class: 'unit' }, unit));
  const taxToggle = h('label', { class: 'row' }, h('span', { style: 'flex:1;font-weight:600' }, '세금 3.3% 반영'),
    h('input', { id: 's-applyTax', type: 'checkbox', checked: settings.applyTax, style: 'width:32px;min-height:32px',
      onchange: (e) => saveSettings({ applyTax: e.target.checked }) }));

  const lastBackup = h('div', { class: 'small' }, `마지막 백업: ${settings.lastBackupAt ? formatDateTime(settings.lastBackupAt) : '아직 없음'}`);
  const run = (fn) => async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try { await fn(); } catch (err) { toast(err.message, 'error'); } finally { btn.disabled = false; }
    const s = await getSettings();
    lastBackup.textContent = `마지막 백업: ${s.lastBackupAt ? formatDateTime(s.lastBackupAt) : '아직 없음'}`;
  };

  const restoreInput = h('input', { id: 's-restore', type: 'file', accept: '.zip,application/zip', multiple: true, style: 'display:none',
    onchange: async (e) => {
      const list = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name));
      e.target.value = '';
      let trips = 0, photos = 0;
      for (const f of list) {
        try { const r = await restoreFile(f); trips += r.trips; photos += r.photos; }
        catch (err) { toast(`${f.name}: ${err.message}`, 'error'); }
      }
      toast(`운행 ${trips}건, 사진 ${photos}장 추가·갱신`);
    } });

  const storage = h('div', { class: 'small' }, '확인 중…');
  (async () => {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    const mb = est ? (est.usage / 1024 / 1024).toFixed(1) : '?';
    storage.textContent = `사용 중: ${mb}MB · ${persisted ? '영구 저장 허용됨' : '영구 저장 허용 안 됨: 크롬에서 앱을 홈 화면에 설치하면 허용될 수 있습니다'}`;
  })();

  root.append(
    h('h1', {}, '설정'),
    h('div', { class: 'card' },
      numField('commissionRate', '수수료율', '%'),
      numField('perCallFee', '건당 정액 수수료', '원'),
      numField('dailyFee', '하루 관리비', '원'),
      numField('targetHourly', '목표 시급', '원'),
      taxToggle,
      h('div', { class: 'small' }, '바꾼 값은 새로 만드는 운행부터 적용됩니다. 하루 관리비는 운행 목록 합계에 바로 반영됩니다.')),
    h('h2', {}, '백업'),
    h('div', { class: 'card' },
      h('p', { class: 'small', style: 'margin-top:0' }, '크롬 데이터를 지우면 앱 기록이 사라집니다. 일주일에 한 번 백업 파일을 만들어 두세요. 백업 파일은 다운로드 폴더에 저장됩니다.'),
      lastBackup,
      h('button', { class: 'primary block', onclick: run(() => makeBackup(true)) }, '백업 만들기 (지난 백업 이후 바뀐 것)'),
      h('button', { class: 'block', onclick: run(() => makeBackup(false)) }, '전체 기록 백업 (사진 제외)'),
      h('button', { class: 'block', onclick: () => restoreInput.click() }, '백업 불러오기'),
      h('p', { class: 'small' }, '불러오기는 지우지 않고 합칩니다. 백업 파일을 여러 개 한 번에 고를 수 있습니다.'),
      h('p', { class: 'small' }, '사진 원본이나 백업 파일이 다운로드 폴더에 안 생기면: 크롬 메뉴(⋮) → 설정 → 사이트 설정 → 자동 다운로드에서 이 앱 주소를 허용하세요.'),
      restoreInput),
    h('h2', {}, '저장 공간'),
    h('div', { class: 'card' }, storage),
  );
}
