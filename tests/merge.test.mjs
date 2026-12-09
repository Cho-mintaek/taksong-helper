import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideMerge } from '../js/core/merge.js';

test('폰에 없으면 추가', () => { assert.equal(decideMerge(undefined, { updatedAt: 1 }), 'add'); });
test('백업이 더 최신이면 갱신', () => { assert.equal(decideMerge({ updatedAt: 100 }, { updatedAt: 200 }), 'update'); });
test('폰이 더 최신이면 건너뜀 (옛 백업)', () => { assert.equal(decideMerge({ updatedAt: 200 }, { updatedAt: 100 }), 'skip'); });
test('같은 백업 두 번이면 건너뜀', () => { assert.equal(decideMerge({ updatedAt: 100 }, { updatedAt: 100 }), 'skip'); });
