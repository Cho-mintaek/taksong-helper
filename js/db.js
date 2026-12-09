// IndexedDB 저장소. 기록과 사진은 이 폰의 브라우저 안에만 저장된다.
import { selectChanged } from './core/backup.js';

const DB_NAME = 'taksong';
const DB_VERSION = 2;
export const QUOTA_MSG = '저장 공간이 부족합니다. 백업 후 오래된 사진을 정리하세요';

export const DEFAULT_SETTINGS = {
  key: 'main', commissionRate: 20, perCallFee: 0, dailyFee: 1000,
  targetHourly: 15000, applyTax: true, lastBackupAt: null,
};

let dbPromise;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = (e) => {
        const d = r.result;
        if (e.oldVersion < 1) {
          d.createObjectStore('settings', { keyPath: 'key' });
          const trips = d.createObjectStore('trips', { keyPath: 'id' });
          trips.createIndex('updatedAt', 'updatedAt');
          const photos = d.createObjectStore('photos', { keyPath: 'id' });
          photos.createIndex('tripId', 'tripId');
          photos.createIndex('updatedAt', 'updatedAt');
        }
        // 버전 2: 휴대폰에 아직 저장하지 않은 카메라 원본 (id = 사진 id). 백업에는 넣지 않는다.
        if (e.oldVersion < 2) {
          d.createObjectStore('originals', { keyPath: 'id' }).createIndex('tripId', 'tripId');
        }
      };
      // 다른 탭(예전 버전)이 열려 있어 업그레이드가 막히면 알린다.
      // 실패를 기억하지 않아(dbPromise = null) 다른 창을 닫은 뒤 화면을 옮기면 다시 연다.
      r.onblocked = () => { dbPromise = null; reject(new Error('앱이 다른 창에서 열려 있습니다. 다른 창을 닫고 다른 화면으로 옮겨 주세요')); };
      r.onsuccess = () => {
        const d = r.result;
        // 새 버전이 DB를 올리려 하면 연결을 닫아 막지 않는다. 다음 호출 때 다시 연다.
        d.onversionchange = () => { d.close(); dbPromise = null; };
        resolve(d);
      };
      r.onerror = () => { dbPromise = null; reject(r.error); };
    });
  }
  return dbPromise;
}

function wrap(err) {
  if (err && err.name === 'QuotaExceededError') return new Error(QUOTA_MSG);
  return err instanceof Error ? err : new Error(`저장 실패: ${err?.message || err}`);
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(wrap(r.error)); });

async function read(store, fn) {
  const t = (await db()).transaction(store, 'readonly');
  return req(fn(t.objectStore(store)));
}

// 쓰기: 트랜잭션이 끝날 때까지 기다린다 (용량 초과는 커밋 시점에 나기도 한다).
async function write(stores, fn) {
  const t = (await db()).transaction(stores, 'readwrite');
  const done = new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = () => rej(wrap(t.error));
    t.onabort = () => rej(wrap(t.error));
  });
  try { await fn(t); } catch (e) { try { t.abort(); } catch {} await done.catch(() => {}); throw wrap(e); }
  await done;
}

const uuid = () => crypto.randomUUID();

export async function getSettings() {
  const s = await read('settings', (st) => st.get('main'));
  return { ...DEFAULT_SETTINGS, ...(s || {}) };
}

export async function saveSettings(patch) {
  const s = { ...(await getSettings()), ...patch, key: 'main' };
  await write('settings', (t) => { t.objectStore('settings').put(s); });
  return s;
}

export async function newTrip(fields = {}) {
  const s = await getSettings();
  const now = Date.now();
  return putTrip({
    id: uuid(), createdAt: now, status: 'assigned',
    from: '', to: '', plate: '', carModel: '', customerPhone: '', memo: '',
    fare: '', toPickupMin: '', toPickupCost: '', driveMin: '', returnMin: '', returnCost: '', extraCost: '',
    commissionRate: s.commissionRate, perCallFee: s.perCallFee, applyTax: s.applyTax,
    pickedAt: null, deliveredAt: null,
    infoDone: false, // 운행 정보 입력 화면을 거쳤는지. 예전 운행(값 없음)은 거친 것으로 본다.
    ...fields,
  });
}

export async function putTrip(trip) {
  trip.updatedAt = Date.now();
  await write('trips', (t) => { t.objectStore('trips').put(trip); });
  return trip;
}

export const getTrip = (id) => read('trips', (st) => st.get(id));

export async function listTrips() {
  const all = await read('trips', (st) => st.getAll());
  return all.filter((t) => !t.deletedAt).sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteTrip(id) {
  const now = Date.now();
  await write(['trips', 'photos', 'originals'], async (t) => {
    const trips = t.objectStore('trips');
    const photos = t.objectStore('photos');
    const trip = await req(trips.get(id));
    if (!trip) return;
    trips.put({ ...trip, deletedAt: now, updatedAt: now });
    const list = await req(photos.index('tripId').getAll(id));
    for (const p of list) if (!p.deletedAt) photos.put({ ...p, blob: null, deletedAt: now, updatedAt: now });
    const originals = t.objectStore('originals');
    for (const key of await req(originals.index('tripId').getAllKeys(id))) originals.delete(key);
  });
}

export async function putPhoto(photo) {
  photo.updatedAt = Date.now();
  await write('photos', (t) => { t.objectStore('photos').put(photo); });
  return photo;
}

export async function listPhotos(tripId) {
  const all = await read('photos', (st) => st.index('tripId').getAll(tripId));
  return all.filter((p) => !p.deletedAt).sort((a, b) => a.savedAt - b.savedAt);
}

// 사진을 지우면 아직 휴대폰에 저장하지 않은 그 사진의 원본도 지운다.
export async function deletePhoto(id) {
  await write(['photos', 'originals'], async (t) => {
    t.objectStore('originals').delete(id);
    const st = t.objectStore('photos');
    const p = await req(st.get(id));
    if (!p) return;
    const now = Date.now();
    st.put({ ...p, blob: null, deletedAt: now, updatedAt: now });
  });
}

// 휴대폰에 아직 저장하지 않은 카메라 원본: { id(사진 id), tripId, fileName, blob, createdAt }.
export async function putOriginal(rec) {
  await write('originals', (t) => { t.objectStore('originals').put(rec); });
  return rec;
}

export async function listOriginals(tripId) {
  const all = await read('originals', (st) => st.index('tripId').getAll(tripId));
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function deleteOriginals(ids) {
  await write('originals', (t) => { const st = t.objectStore('originals'); ids.forEach((id) => st.delete(id)); });
}

// 운행별 원본 장수. 사진 데이터는 읽지 않도록 키 커서만 쓴다.
export async function countOriginalsByTrip() {
  const t = (await db()).transaction('originals', 'readonly');
  const m = new Map();
  return new Promise((resolve, reject) => {
    const c = t.objectStore('originals').index('tripId').openKeyCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) { resolve(m); return; }
      m.set(cur.key, (m.get(cur.key) || 0) + 1);
      cur.continue();
    };
    c.onerror = () => reject(wrap(c.error));
  });
}

// 백업용: since 이후 바뀐 기록 (삭제 표시 포함).
export async function changedSince(since) {
  const range = since == null ? null : IDBKeyRange.lowerBound(since, true);
  const trips = await read('trips', (st) => st.index('updatedAt').getAll(range));
  const photos = await read('photos', (st) => st.index('updatedAt').getAll(range));
  return { trips: selectChanged(trips, since), photos: selectChanged(photos, since) };
}

// 복원용: updatedAt을 바꾸지 않고 그대로 저장.
export async function putRaw(store, record) {
  await write(store, (t) => { t.objectStore(store).put(record); });
}

export const getRaw = (store, id) => read(store, (st) => st.get(id));
