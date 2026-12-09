import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectChanged, buildManifest, parseManifest, backupFileName } from '../js/core/backup.js';

test('변경분 선택', () => {
  const rs = [{ updatedAt: 5 }, { updatedAt: 10 }];
  assert.equal(selectChanged(rs, 5).length, 1);
  assert.equal(selectChanged(rs, null).length, 2);
});
test('manifest의 사진 메타', () => {
  const m = buildManifest({
    trips: [{ id: 't1', updatedAt: 1 }],
    photos: [{ id: 'p1', tripId: 't1', blob: 'B', updatedAt: 1 }, { id: 'p2', tripId: 't1', blob: null, deletedAt: 2, updatedAt: 2 }],
    since: null, now: 99,
  });
  assert.equal(m.app, 'taksong-helper'); assert.equal(m.version, 1); assert.equal(m.createdAt, 99);
  assert.ok(!('blob' in m.photos[0]));
  assert.equal(m.photos[0].file, 'photos/p1.jpg');
  assert.equal(m.photos[1].file, null);
});
test('manifest 해석', () => {
  const m = parseManifest(JSON.stringify(buildManifest({ trips: [], photos: [], since: 1, now: 2 })));
  assert.equal(m.since, 1);
  assert.throws(() => parseManifest('{"app":"x"}'), /탁송 도우미 백업 파일이 아닙니다/);
  assert.throws(() => parseManifest('not json'), /탁송 도우미 백업 파일이 아닙니다/);
});
test('백업 파일 이름', () => {
  assert.equal(backupFileName(new Date(2026, 11, 9, 14, 32).getTime()), '탁송백업_20261209_1432.zip');
});

import { needsBackup } from '../js/core/backup.js';
test('백업 알림 조건', () => {
  const DAY = 86400000, now = 100 * DAY;
  assert.equal(needsBackup(null, 0, now), false);
  assert.equal(needsBackup(null, 1, now), true);
  assert.equal(needsBackup(now - 7 * DAY, 3, now), false);
  assert.equal(needsBackup(now - 7 * DAY - 1, 3, now), true);
});

test('manifest에 설정 포함', () => {
  const s = { key: 'main', commissionRate: 25 };
  assert.deepEqual(buildManifest({ trips: [], photos: [], since: null, now: 1, settings: s }).settings, s);
});
