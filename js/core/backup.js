// 백업 ZIP 안의 backup.json 구성과 해석 (순수 함수).
import { formatStamp } from './names.js';

const APP = 'taksong-helper';
const VERSION = 1;

export function selectChanged(records, since) {
  if (since == null) return records;
  return records.filter((r) => r.updatedAt > since);
}

export function buildManifest({ trips, photos, since, now }) {
  return {
    app: APP, version: VERSION, createdAt: now, since,
    trips,
    photos: photos.map(({ blob, ...meta }) => ({ ...meta, file: meta.deletedAt ? null : `photos/${meta.id}.jpg` })),
  };
}

export function parseManifest(json) {
  let m;
  try { m = JSON.parse(json); } catch { m = null; }
  if (!m || m.app !== APP || m.version !== VERSION) throw new Error('탁송 도우미 백업 파일이 아닙니다');
  return m;
}

export function backupFileName(ms) {
  return `탁송백업_${formatStamp(ms)}.zip`;
}
