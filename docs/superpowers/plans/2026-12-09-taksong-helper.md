# 탁송 도우미 앱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 안드로이드 크롬에 설치해 쓰는 오프라인 PWA. 콜 계산기와 차량 사진 운행 기록을 제공하고, 데이터는 폰에만 저장한다.

**Architecture:** 빌드 없는 정적 사이트. 순수 로직(계산, 파일 이름, ZIP, 병합, 백업 구성)은 `js/core/`의 ES 모듈로 분리해 `node --test`로 검증한다. 브라우저 전용 코드(IndexedDB, 캔버스, 화면)는 `js/`에 두고 로컬 서버 + Chrome 모바일 화면으로 검증한다. 해시 라우팅 SPA.

**Tech Stack:** HTML/CSS, 바닐라 JS ES 모듈, IndexedDB, Canvas, Service Worker, Node 22 `node:test`(테스트 전용), Python `http.server`(로컬 확인), `gh` CLI(배포).

**Spec:** `docs/design.html`

**설계서와 다른 점 (구현자 판단):** 설계서 8절은 스크립트를 `index.html` 한 파일에 넣는다고 했다. 순수 로직을 테스트하려고 `js/` 모듈로 나눈다. 빌드 도구는 여전히 없다.

## Global Constraints

- 외부 라이브러리, CDN, 빌드 도구 금지. 테스트도 Node 내장 `node:test`, `node:assert`만 쓴다.
- 데이터는 폰 밖으로 보내지 않는다. 네트워크 요청은 같은 출처의 정적 파일뿐이다.
- 화면 문구는 한국어.
- 기본 설정: `commissionRate: 20`, `perCallFee: 0`, `dailyFee: 1000`, `targetHourly: 15000`, `applyTax: true`, 세율 3.3%, 노랑 기준 목표의 70%.
- 사진 칸: `front` 앞, `rear` 뒤, `left` 왼쪽, `right` 오른쪽, `dash` 계기판, `wheel` 휠, `extra` 추가(여러 장).
- 단계: `pickup` 인수, `dropoff` 인계. 운행 상태: `assigned` 배차, `picked` 인수 완료, `delivered` 인계 완료, `canceled` 취소.
- 앱 안 사본: 긴 변 1600px, JPEG 품질 0.85, 하단에 시각·차량번호·단계·각도 글자. 갤러리 사진이면 "갤러리" 추가.
- 원본 파일 이름: `탁송_YYYYMMDD_HHmm_<차량번호>_<단계>_<각도>.jpg`
- 시각은 모두 epoch ms 숫자. ID는 `crypto.randomUUID()`.
- 삭제는 `deletedAt` 기록(tombstone). 사진 삭제 시 blob은 `null`로 비운다.
- 백업 알림: 마지막 백업이 7일 넘게 지났거나 없고, 운행 기록이 하나 이상 있을 때.
- 야외 가독성: 기본 글자 18px 이상, 버튼 높이 48px 이상, 높은 대비.

## Review Focus

1. **디코딩 못 하는 사진 파일**(HEIC, 깨진 파일): 기록을 만들지 않고 "사진을 읽을 수 없습니다" 오류를 띄운다. → Task 6 Step 4 확인 항목.
2. **저장 공간 부족**(`QuotaExceededError`): 조용히 실패하지 않고 "저장 공간이 부족합니다. 백업 후 오래된 사진을 정리하세요"를 띄운다. → Task 3 `putPhoto`가 오류를 던지고 Task 6이 표시. Task 6 Step 4 확인 항목.
3. **빈칸·0·음수 입력**: 계산기에 `NaN`, `Infinity`가 보이지 않는다. 시간 0이면 시간당은 "-". → Task 1 테스트.
4. **차량번호가 비었거나 파일 이름에 못 쓰는 문자**: `번호미상`으로 대체하고 `/\:*?"<>|`와 공백을 지운다. → Task 2 테스트.
5. **같은 백업을 두 번 불러오기, 더 오래된 백업 불러오기**: 중복이 생기지 않고 폰의 최신 기록이 덮어써지지 않는다. → Task 4 테스트.

---

## File Structure

```
index.html              화면 뼈대, CSS, 하단 탭, 모듈 진입점
manifest.webmanifest   설치 정보
sw.js                   오프라인 캐시 (cache-first, 버전 문자열로 교체)
icons/icon-192.png, icons/icon-512.png
js/core/calc.js         콜 계산 (순수)
js/core/names.js        라벨, 파일 이름, 사진 글자 (순수)
js/core/zip.js          무압축 ZIP 쓰기/읽기, crc32 (순수)
js/core/merge.js        병합 판정 (순수)
js/core/backup.js       백업 JSON 구성·해석, 변경분 선택 (순수)
js/db.js                IndexedDB 래퍼
js/photo.js             이미지 축소·글자 찍기, 파일 다운로드
js/app.js               라우터, 탭, 공통 UI(토스트, 확인창, 배너, 첫 실행 안내)
js/views/calc.js        계산기 화면
js/views/trips.js       운행 목록 화면
js/views/trip.js        운행 상세 화면
js/views/settings.js    설정·백업 화면
tests/*.test.mjs        core 모듈 테스트
tools/make-icons.mjs    PNG 아이콘 생성 (node 내장 zlib만 사용)
```

---

### Task 1: 프로젝트 시작 + 콜 계산

**Files:**
- Create: `js/core/calc.js`, `tests/calc.test.mjs`, `package.json`(`{"type":"module","scripts":{"test":"node --test tests/"}}`), `.gitignore`

**Interfaces:**
- Produces:
  - `toNum(v: string|number|null|undefined) -> number` — 쉼표 제거, 숫자 아니면 0.
  - `calcCall(input, settings) -> { commission, tax, costs, net, totalMin, hourly, verdict }`
    - `input`: `{ fare, toPickupMin, toPickupCost, driveMin, returnMin, returnCost, extraCost }` (각 값은 `toNum`으로 변환)
    - `settings`: `{ commissionRate, perCallFee, applyTax, targetHourly }` (`perCallFee` 없으면 0)
    - `commission = Math.round(fare * commissionRate / 100) + perCallFee`, `tax = applyTax ? Math.round(fare * 0.033) : 0`, `costs = toPickupCost + returnCost + extraCost`
    - `hourly`: `totalMin > 0` 이면 `Math.round(net / (totalMin / 60))`, 아니면 `null`
    - `verdict`: `fare <= 0 || hourly === null` → `'none'`; `hourly >= target` → `'good'`; `hourly >= target * 0.7` → `'ok'`; 그 외 `'bad'`
  - `TAX_RATE = 0.033`
  - `dayTotal(nets: number[], dailyFee: number) -> number` — 빈 배열이면 0, 아니면 합계 − dailyFee

- [ ] **Step 1: `git init`, `package.json`, `.gitignore`(`node_modules/`) 만들기**

- [ ] **Step 2: 실패하는 테스트 작성** (`tests/calc.test.mjs`)

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcCall, toNum, dayTotal } from '../js/core/calc.js';
const S = { commissionRate: 20, applyTax: true, targetHourly: 15000 };
const base = { fare: 45000, toPickupMin: 20, toPickupCost: 1500, driveMin: 70, returnMin: 60, returnCost: 9800, extraCost: 0 };

test('기본 계산', () => {
  const r = calcCall(base, S);
  assert.deepEqual(r, { commission: 9000, tax: 1485, costs: 11300, net: 23215, totalMin: 150, hourly: 9286, verdict: 'bad' });
});
test('건당 정액 수수료', () => { assert.equal(calcCall(base, { ...S, perCallFee: 2000 }).commission, 11000); });
test('하루 합계', () => { assert.equal(dayTotal([10000, 5000], 1000), 14000); assert.equal(dayTotal([], 1000), 0); });
test('세금 끄면 tax 0', () => { assert.equal(calcCall(base, { ...S, applyTax: false }).tax, 0); });
test('판정 경계', () => {
  assert.equal(calcCall({ fare: 15000, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'good');
  assert.equal(calcCall({ fare: 10500, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'ok');
  assert.equal(calcCall({ fare: 10499, driveMin: 60 }, { commissionRate: 0, applyTax: false, targetHourly: 15000 }).verdict, 'bad');
});
test('빈 입력은 NaN 없이 none', () => {
  const r = calcCall({ fare: '', driveMin: '' }, S);
  assert.equal(r.hourly, null); assert.equal(r.verdict, 'none');
  for (const v of Object.values(r)) if (typeof v === 'number') assert.ok(Number.isFinite(v));
});
test('시간 0이면 hourly null', () => { assert.equal(calcCall({ fare: 30000 }, S).hourly, null); });
test('손해 콜은 음수 순수익, bad', () => {
  const r = calcCall({ fare: 10000, driveMin: 30, returnCost: 20000 }, S);
  assert.ok(r.net < 0); assert.equal(r.verdict, 'bad');
});
test('toNum', () => {
  assert.equal(toNum('45,000'), 45000); assert.equal(toNum(''), 0);
  assert.equal(toNum('abc'), 0); assert.equal(toNum(undefined), 0); assert.equal(toNum(12), 12);
});
```

- [ ] **Step 3: 실패 확인** — Run: `npm test` / Expected: FAIL, `Cannot find module`

- [ ] **Step 4: `js/core/calc.js` 구현** (위 Interfaces 그대로)

- [ ] **Step 5: 통과 확인** — Run: `npm test` / Expected: 9 pass, 0 fail

- [ ] **Step 6: Commit** — `git add -A && git commit -m "feat: 콜 계산 로직"`

---

### Task 2: 라벨, 파일 이름, 사진 글자

**Files:**
- Create: `js/core/names.js`, `tests/names.test.mjs`

**Interfaces:**
- Produces:
  - `STAGE_LABELS = { pickup: '인수', dropoff: '인계' }`
  - `SLOT_LABELS = { front: '앞', rear: '뒤', left: '왼쪽', right: '오른쪽', dash: '계기판', wheel: '휠', extra: '추가' }`
  - `FIXED_SLOTS = ['front','rear','left','right','dash','wheel']`
  - `STATUS_LABELS = { assigned: '배차', picked: '인수 완료', delivered: '인계 완료', canceled: '취소' }`
  - `formatStamp(ms: number) -> 'YYYYMMDD_HHmm'` (로컬 시각)
  - `formatDateTime(ms) -> 'YYYY-MM-DD HH:mm'`, `formatDateKey(ms) -> 'YYYY-MM-DD'`
  - `safePlate(plate?: string) -> string` — 공백과 `/\:*?"<>|` 제거, 비면 `'번호미상'`
  - `photoFileName(trip: {plate}, photo: {stage, slot}, ms: number, extraIndex?: number) -> string` — `extra`이면 각도 자리에 `추가${extraIndex}`
  - `stampLines(trip, photo: {stage, slot, source}, ms, extraIndex?) -> string[]` — `[formatDateTime(ms), '<plate 또는 번호미상> · 인수 · 앞']`, `source === 'gallery'`면 세 번째 줄 `'갤러리'`
  - `formatWon(n: number) -> '23,215원'`, `formatMinutes(min) -> '2시간 30분' | '45분' | '0분'`

- [ ] **Step 1: 실패하는 테스트 작성** — 시각은 `new Date(2026, 11, 9, 14, 32).getTime()` 사용(로컬 시간대 무관).
  - `photoFileName({plate:'12가 3456'}, {stage:'pickup', slot:'front'}, t)` === `'탁송_20261209_1432_12가3456_인수_앞.jpg'`
  - `photoFileName({plate:''}, {stage:'dropoff', slot:'extra'}, t, 2)` === `'탁송_20261209_1432_번호미상_인계_추가2.jpg'`
  - `safePlate('12/가:3*4?5"6<>|')` === `'12가3456'`
  - `stampLines({plate:'12가3456'}, {stage:'pickup', slot:'dash', source:'gallery'}, t)` deepEqual `['2026-12-09 14:32', '12가3456 · 인수 · 계기판', '갤러리']`
  - `formatWon(23215)` === `'23,215원'`, `formatWon(-500)` === `'-500원'`
  - `formatMinutes(150)` === `'2시간 30분'`, `formatMinutes(45)` === `'45분'`, `formatMinutes(120)` === `'2시간'`

- [ ] **Step 2: 실패 확인** — `npm test` / FAIL

- [ ] **Step 3: `js/core/names.js` 구현**

- [ ] **Step 4: 통과 확인** — `npm test` / 전부 pass

- [ ] **Step 5: Commit** — `git commit -m "feat: 라벨과 파일 이름 규칙"`

---

### Task 3: ZIP + 병합 + 백업 구성 (순수 로직)

**Files:**
- Create: `js/core/zip.js`, `js/core/merge.js`, `js/core/backup.js`, `tests/zip.test.mjs`, `tests/merge.test.mjs`, `tests/backup.test.mjs`

**Interfaces:**
- Produces:
  - `crc32(data: Uint8Array) -> number` (unsigned)
  - `createZip(entries: {name: string, data: Uint8Array, date?: Date}[]) -> Uint8Array` — 무압축(method 0), 파일 이름 UTF-8(general purpose bit 11), local header + central directory + EOCD. ZIP64 없음.
  - `readZip(buf: Uint8Array) -> {name: string, data: Uint8Array}[]` — EOCD에서 central directory를 읽는다. method 0 아니면 `throw new Error('지원하지 않는 ZIP 형식입니다')`. EOCD 없으면 `throw new Error('ZIP 파일이 아닙니다')`.
  - `decideMerge(local?: {updatedAt}, incoming: {updatedAt}) -> 'add'|'update'|'skip'` — local 없으면 add, `incoming.updatedAt > local.updatedAt`면 update, 그 외 skip. 운행·사진 공통.
  - `selectChanged(records: {updatedAt}[], since: number|null) -> records` — `since`가 null이면 전부, 아니면 `updatedAt > since`.
  - `buildManifest({trips, photos, since, now}) -> object` — `{ app: 'taksong-helper', version: 1, createdAt: now, since, trips, photos }`. `photos`는 blob을 뺀 메타에 `file: 'photos/<id>.jpg'`(삭제된 사진은 `file: null`).
  - `parseManifest(json: string) -> object` — `app`과 `version === 1` 검사, 아니면 `throw new Error('탁송 도우미 백업 파일이 아닙니다')`.
  - `backupFileName(ms) -> '탁송백업_YYYYMMDD_HHmm.zip'`

- [ ] **Step 1: 실패하는 테스트 작성**
  - zip: `crc32(new TextEncoder().encode('123456789')) === 0xCBF43926`; `[{name:'backup.json'}, {name:'photos/가나.jpg', data: 1KB 임의 바이트}]` 왕복 시 이름과 바이트 동일; 빈 `Uint8Array(10)` → `'ZIP 파일이 아닙니다'` 오류.
  - zip 외부 호환: 테스트가 만든 ZIP을 임시 파일로 쓰고 `python -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.namelist())" <path>`를 `child_process.execFileSync`로 실행해 `가나.jpg`가 이름에 있는지 확인.
  - merge: 없음→`add`; local 100, incoming 200→`update`; local 200, incoming 100→`skip`; 같은 값→`skip`(같은 백업 두 번).
  - backup: `selectChanged([{updatedAt:5},{updatedAt:10}], 5)` 길이 1; `null`이면 2; `buildManifest`의 사진 메타에 `blob` 키 없음, 삭제 사진 `file === null`; `parseManifest('{"app":"x"}')` 오류; `backupFileName(new Date(2026,11,9,14,32).getTime()) === '탁송백업_20261209_1432.zip'`.

- [ ] **Step 2: 실패 확인** — `npm test` / FAIL

- [ ] **Step 3: 세 모듈 구현.** `backup.js`는 `names.js`의 `formatStamp`를 재사용한다.

- [ ] **Step 4: 통과 확인** — `npm test` / 전부 pass

- [ ] **Step 5: Commit** — `git commit -m "feat: ZIP, 병합, 백업 구성 로직"`

---

### Task 4: 저장소(IndexedDB) + 앱 뼈대 + 계산기 화면

**Files:**
- Create: `js/db.js`, `js/app.js`, `js/views/calc.js`, `index.html`

**Interfaces:**
- Consumes: Task 1 `calcCall`, `toNum`; Task 2 `formatWon`, `formatMinutes`
- Produces (`js/db.js`, 모두 async):
  - DB 이름 `taksong`, 버전 1. 저장소 `settings`(keyPath `key`), `trips`(keyPath `id`, 인덱스 `updatedAt`), `photos`(keyPath `id`, 인덱스 `tripId`, `updatedAt`).
  - `DEFAULT_SETTINGS = { key:'main', commissionRate:20, perCallFee:0, dailyFee:1000, targetHourly:15000, applyTax:true, lastBackupAt:null }`
  - `getSettings() -> settings` (없으면 기본값), `saveSettings(patch) -> settings`
  - `newTrip(fields) -> trip` — `id`, `createdAt`, `status:'assigned'`, 빈 문자열 필드, 현재 설정의 `commissionRate`·`perCallFee`·`applyTax` 복사, `updatedAt`. 저장까지 한다.
  - `putTrip(trip) -> trip` — `updatedAt = Date.now()` 설정 후 저장
  - `getTrip(id)`, `listTrips() -> trip[]` (`deletedAt` 없는 것, `createdAt` 내림차순)
  - `deleteTrip(id)` — 운행과 그 사진 모두 tombstone
  - `putPhoto(photo) -> photo`, `listPhotos(tripId) -> photo[]` (삭제 제외), `deletePhoto(id)` (tombstone, `blob:null`)
  - `changedSince(since) -> {trips, photos}` (tombstone 포함)
  - `putRaw(storeName, record)` — `updatedAt`을 바꾸지 않고 그대로 저장 (복원용)
  - `getRaw(storeName, id)`
  - 쓰기 트랜잭션 오류가 `QuotaExceededError`면 `throw new Error('저장 공간이 부족합니다. 백업 후 오래된 사진을 정리하세요')`
- Produces (`js/app.js`): `toast(msg, kind?: 'info'|'error')`, `confirmBox(msg) -> Promise<boolean>`(자체 모달, `window.confirm` 금지), `navigate(hash)`. 라우트: `#/calc`(기본), `#/trips`, `#/trip/<id>`, `#/settings`. 각 view 모듈은 `export function render(root: HTMLElement, params) -> void|Promise<void>`.

- [ ] **Step 1: `index.html`** — `<meta viewport>`, `theme-color`, manifest 링크, `<main id="view">`, 하단 고정 탭 3개(계산기·운행·설정, 현재 탭 강조), 토스트·모달 컨테이너, `<script type="module" src="js/app.js">`. CSS는 Global Constraints의 가독성 값을 따른다. 판정 색 클래스 `.v-good`(초록) `.v-ok`(노랑) `.v-bad`(빨강) `.v-none`(회색).

- [ ] **Step 2: `js/db.js`, `js/app.js` 구현.** app 시작 시 `navigator.storage.persist()` 요청.

- [ ] **Step 3: 계산기 화면 구현.** 입력 7개(`inputmode="numeric"`), 입력 즉시 결과 갱신, 결과에 순수익·총 시간·시간당·판정 색. 시간당 `null`이면 `-`. 입력 값은 `sessionStorage`의 `calcInput`에 보관해 탭을 옮겨도 남게 한다. [초기화], [이 콜로 운행 시작] → `newTrip({fare, toPickupMin, ...})` 후 `#/trip/<id>`로 이동하고 입력을 비운다.

- [ ] **Step 4: 브라우저 확인.** Run: `python -m http.server 8080` (프로젝트 루트, 백그라운드). Chrome 모바일 화면(412×915)으로 `http://localhost:8080/#/calc` 열기.
  - Task 1 기본 예시 값 입력 → 순수익 `23,215원`, 총 시간 `2시간 30분`, 시간당 `9,286원`, 빨강.
  - 요금만 지우면 시간당 `-`, 회색. 콘솔 오류 없음.
  - 계산기 → 설정 탭 → 계산기로 돌아와도 입력 유지.
  - [이 콜로 운행 시작] 후 DevTools IndexedDB `taksong/trips`에 기록 1건, `fare: 45000`.

- [ ] **Step 5: Commit** — `git commit -m "feat: 저장소, 앱 뼈대, 계산기 화면"`

---

### Task 5: 운행 목록 + 운행 상세(사진 제외)

**Files:**
- Create: `js/views/trips.js`, `js/views/trip.js`

**Interfaces:**
- Consumes: Task 4 db 함수, `toast`, `confirmBox`, `navigate`; Task 1 `calcCall`; Task 2 라벨·포맷 함수
- Produces: `tripNet(trip) -> number` (`js/views/trips.js`에서 export, 운행에 복사된 `commissionRate`·`perCallFee`·`applyTax`로 `calcCall(...).net`)

- [ ] **Step 1: 운행 목록.** 맨 위 이번 달 합계(건수, 순수익; `canceled` 제외). 백업 알림 배너(Global Constraints 조건, 누르면 `#/settings`). [+ 새 운행] → `newTrip({})` 후 상세로. 날짜(`formatDateKey(createdAt)`)별 묶음, 묶음 제목에 건수·`dayTotal`(취소 제외 순수익, 현재 설정의 `dailyFee`). 월 합계도 날짜별 `dayTotal`의 합. 항목: 출발지→도착지, 차량번호, 상태 라벨, 순수익.

- [ ] **Step 2: 운행 상세(정보 부분).** 입력: 출발지, 도착지, 차량번호, 차종, 고객 연락처(`type="tel"`), 메모, 요금과 시간·비용 6개. 입력이 바뀌면 300ms 뒤 `putTrip`. 순수익·시간당 표시. 상태 버튼: [인수 완료](`pickedAt` 기록), [인계 완료](`deliveredAt` 기록), [취소]. 완료 시각 표시. [운행 삭제]는 `confirmBox`를 두 번 거친 뒤 `deleteTrip` → 목록으로.

- [ ] **Step 3: 브라우저 확인.**
  - 새 운행 2건(하나는 취소) 만들기 → 월 합계는 취소 제외 1건.
  - 차량번호 입력 후 새로고침해도 남음.
  - 인수 완료 누르면 시각 표시, 새로고침해도 남음.
  - 삭제 두 번 확인 후 목록에서 사라짐, IndexedDB에는 `deletedAt` 있는 기록으로 남음.

- [ ] **Step 4: Commit** — `git commit -m "feat: 운행 목록과 상세"`

---

### Task 6: 사진 촬영·저장·보기

**Files:**
- Create: `js/photo.js`
- Modify: `js/views/trip.js` (사진 구역 추가)

**Interfaces:**
- Consumes: Task 2 `photoFileName`, `stampLines`, 라벨; Task 4 `putPhoto`, `listPhotos`, `deletePhoto`, `toast`, `confirmBox`
- Produces (`js/photo.js`):
  - `makeStampedCopy(file: Blob, lines: string[]) -> Promise<Blob>` — `createImageBitmap(file, { imageOrientation: 'from-image' })`, 긴 변 1600px 이하로 축소(작으면 그대로), 하단 띠(검정 60% 불투명) 위 흰 글자, 글자 크기 `Math.round(width * 0.035)`, `canvas.toBlob('image/jpeg', 0.85)`. 디코딩 실패 시 `throw new Error('사진을 읽을 수 없습니다')`.
  - `downloadBlob(blob: Blob, fileName: string) -> void` — `<a download>` + object URL, 클릭 후 URL 해제.

- [ ] **Step 1: `js/photo.js` 구현.**

- [ ] **Step 2: 상세 화면 사진 구역.** 인수·인계 구역 각각: 제목에 `n/6`(고정 칸 채운 수), 고정 6칸 그리드 + 추가 칸 목록 + [추가 사진]. 빈 칸은 회색 점선과 각도 이름. 칸을 누르면 시트: [카메라로 촬영](`<input type=file accept="image/*" capture="environment">`), [갤러리에서 선택](`capture` 없음).
  - 처리 순서: `ms = Date.now()` → `makeStampedCopy` → (카메라면) `downloadBlob(원본 file, photoFileName(...))` → `putPhoto({ id, tripId, stage, slot, source, blob, originalFileName, savedAt: ms, updatedAt: ms })`. 같은 고정 칸에 이미 사진이 있으면 확인 후 기존 사진을 `deletePhoto`하고 교체.
  - 원본 다운로드가 예외를 던져도 사본 저장은 계속하고 `toast('원본 저장 실패…', 'error')`.
  - `makeStampedCopy`·`putPhoto` 오류는 `toast(err.message, 'error')`, 기록 만들지 않음.
  - 썸네일: object URL(화면 떠날 때 해제), 갤러리 출처면 "갤러리" 배지.
  - 썸네일 누르면 전체 화면 보기 + [교체] [삭제](`confirmBox`) [닫기].
  - [이 운행 사진 모두 저장]: 각 사본을 `photoFileName`으로 `downloadBlob`.

- [ ] **Step 3: 테스트용 이미지 준비.** 스크래치패드에 node로 만든 3000×2000 JPEG가 없으므로, 확인용 이미지는 Chrome에서 캔버스로 만든 JPEG를 다운로드해 쓰거나 Windows 기본 사진(`C:\Windows\Web\Wallpaper` 아래 jpg)을 쓴다. 깨진 파일은 텍스트 파일 이름을 `.jpg`로 바꿔 만든다.

- [ ] **Step 4: 브라우저 확인** (`file_upload`로 갤러리 경로 검증; 카메라 경로는 배포 후 실제 폰에서 확인)
  - 인수 앞 칸에 큰 jpg 업로드 → 썸네일, "갤러리" 배지, 제목 `1/6`. IndexedDB 사본 `blob.size`가 원본보다 작고, 이미지 긴 변 1600.
  - 크게 보기에서 하단에 `2026-12-.. ..:..`, `<차량번호> · 인수 · 앞`, `갤러리` 글자 보임.
  - 같은 칸 다시 업로드 → 교체 확인 후 칸에 1장만.
  - 깨진 `.jpg` 업로드 → 오류 토스트 "사진을 읽을 수 없습니다", 기록 수 변화 없음.
  - `QuotaExceededError` 표시: DevTools 콘솔에서 `putPhoto`가 해당 오류 메시지를 던지는 경로를 확인(가짜 오류를 던지게 일시 패치 후 되돌림) → 토스트에 "저장 공간이 부족합니다" 보임.
  - [이 운행 사진 모두 저장] → 다운로드 이름이 `탁송_..._인수_앞.jpg` 형식.

- [ ] **Step 5: Commit** — `git commit -m "feat: 차량 사진 촬영과 저장"`

---

### Task 7: 설정 + 백업/복원 + 첫 실행 안내

**Files:**
- Create: `js/views/settings.js`
- Modify: `js/app.js` (첫 실행 안내)

**Interfaces:**
- Consumes: Task 3 `createZip`, `readZip`, `decideMerge`, `buildManifest`, `parseManifest`, `backupFileName`; Task 4 db 함수; Task 6 `downloadBlob`

- [ ] **Step 1: 설정 입력.** 수수료율(%), 건당 정액 수수료(원), 하루 관리비(원), 목표 시급(원), 세금 3.3% 반영(토글). 바뀌면 `saveSettings`. 기존 운행 값은 바뀌지 않는다(운행마다 복사본).

- [ ] **Step 2: 백업.**
  - [백업 만들기]: `since = settings.lastBackupAt` → `changedSince(since)` → 바뀐 게 없으면 토스트 "새로 백업할 내용이 없습니다". 있으면 `backup.json` + 살아 있는 사진 `photos/<id>.jpg`로 `createZip` → `downloadBlob(.., backupFileName(now))` → `saveSettings({ lastBackupAt: now })`.
  - [전체 기록 백업(사진 제외)]: `changedSince(null)`, 사진 파일 없이 manifest만(`photos` 메타는 포함, `file`은 null) → `탁송기록_YYYYMMDD_HHmm.zip`. `lastBackupAt`은 바꾸지 않는다.
  - 마지막 백업 시각 표시(없으면 "아직 없음").

- [ ] **Step 3: 복원.** [백업 불러오기] `<input type=file accept=".zip" multiple>` → 파일 이름순 정렬 → 각 ZIP: `readZip` → `parseManifest` → 운행·사진마다 `decideMerge(getRaw(...), incoming)`; `add`/`update`면 `putRaw`(사진은 `file`이 있으면 ZIP의 바이트로 `blob` 생성, 없고 tombstone이 아니면 건너뜀). 결과 토스트 "운행 n건, 사진 m장 추가·갱신". 오류면 그 파일 이름과 메시지를 토스트.

- [ ] **Step 4: 저장 공간 표시.** `navigator.storage.estimate()`의 사용량(MB)과 `navigator.storage.persisted()` 결과("영구 저장 허용됨" / "허용 안 됨: 크롬에서 앱을 홈 화면에 설치하면 허용될 수 있습니다").

- [ ] **Step 5: 첫 실행 안내.** `localStorage.onboarded` 없으면 모달: ① 사진 원본은 찍는 즉시 다운로드 폴더에 저장됨 ② 처음에 "여러 파일 다운로드" 허용을 눌러야 함 ③ 크롬 데이터를 지우면 앱 기록이 사라지니 일주일에 한 번 백업. [확인] → 플래그 저장.

- [ ] **Step 6: 브라우저 확인.**
  - 운행 2건 + 사진 2장 → [백업 만들기] → ZIP 다운로드. `python -c "import zipfile,sys; print(zipfile.ZipFile(sys.argv[1]).namelist())" <zip>`로 `backup.json`과 `photos/` 2개 확인.
  - 바로 다시 [백업 만들기] → "새로 백업할 내용이 없습니다".
  - DevTools에서 IndexedDB `taksong` 삭제 → 새로고침 → 백업 불러오기 → 운행 2건, 사진 2장 복원, 사진 보임.
  - 같은 ZIP을 한 번 더 불러오기 → 결과 "0건, 0장", 중복 없음.
  - 운행 하나의 메모를 고친 뒤 옛 ZIP 불러오기 → 고친 메모 유지.
  - 설정에서 수수료율 30으로 바꿔도 기존 운행 순수익 그대로, 계산기 결과는 바뀜.

- [ ] **Step 7: Commit** — `git commit -m "feat: 설정, 증분 백업, 복원"`

---

### Task 8: 오프라인·설치(PWA) + 배포

**Files:**
- Create: `manifest.webmanifest`, `sw.js`, `tools/make-icons.mjs`, `icons/icon-192.png`, `icons/icon-512.png`, `README.html`(사용자용 설치·백업 안내, 한국어)
- Modify: `js/app.js` (서비스 워커 등록)

- [ ] **Step 1: 아이콘.** `tools/make-icons.mjs`: node 내장 `zlib`으로 RGBA PNG 작성. 짙은 남색 배경 + 흰색 단순 자동차 실루엣(사각형·원 조합). `node tools/make-icons.mjs` → 두 파일 생성.

- [ ] **Step 2: manifest.** `name: '탁송 도우미'`, `short_name: '탁송'`, `start_url: './#/calc'`, `scope: './'`, `display: 'standalone'`, `background_color`, `theme_color`, 아이콘 2개(`purpose: 'any maskable'`). 모든 경로는 상대 경로(GitHub Pages 하위 경로 대응).

- [ ] **Step 3: sw.js.** `CACHE = 'taksong-v1'`. install에서 앱 파일 전부 캐시(목록 상수), activate에서 옛 캐시 삭제, fetch는 같은 출처 GET만 cache-first 후 네트워크. `app.js`에서 `navigator.serviceWorker.register('./sw.js')`. 파일을 고치면 `CACHE` 버전을 올린다는 주석.

- [ ] **Step 4: 브라우저 확인.** DevTools Application: manifest 오류 없음, 서비스 워커 activated. Network를 Offline으로 바꾸고 새로고침 → 앱 동작, 계산기·운행 목록 보임. `npm test` 전부 pass.

- [ ] **Step 5: Commit** — `git commit -m "feat: 오프라인 동작과 홈 화면 설치"`

- [ ] **Step 6: 배포 (사용자 필요).** `gh auth status`로 로그인 확인. 안 돼 있으면 사용자에게 GitHub 가입과 `! gh auth login` 실행을 요청하고 멈춘다. 로그인되면 공개 저장소 `taksong-helper` 생성·push(`gh repo create taksong-helper --public --source . --push`), `gh api -X POST repos/{owner}/taksong-helper/pages -f "source[branch]=main" -f "source[path]=/"`로 Pages 켜기. 공개 전 사용자에게 저장소가 공개된다는 점(코드·설계서만, 기록 데이터 아님)을 확인받는다.

- [ ] **Step 7: 실제 폰 확인 안내.** 주소를 사용자에게 주고 확인 목록 전달: 홈 화면에 추가, 카메라 촬영 → 다운로드 폴더에 원본 생기는지, 비행기 모드에서 앱 열리는지, 백업 ZIP 생기는지.
