# 빠른 사진 촬영 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 운행 상세의 인수·인계 구역에 [연속 촬영](앱 안 카메라)과 [한 번에 올리기](갤러리 여러 장)를 추가한다.

**Architecture:** 칸 배정 규칙은 `js/core/slots.js` 순수 함수로 두고 node로 테스트한다. 세 가지 사진 입력 경로(칸별, 연속, 일괄)는 `js/views/photos.js`의 공통 저장 함수 하나를 쓴다. 카메라 화면은 `js/views/camera.js`로 분리한다.

**Tech Stack:** 기존과 같음. 추가 브라우저 API: `getUserMedia`, `ImageCapture`.

**Spec:** `docs/design.html` 9-1절

## Global Constraints

- 고정 칸 순서: `front, rear, left, right, dash, wheel` (`FIXED_SLOTS`).
- 연속 촬영 사진: 출처 `camera`, 원본 다운로드 → 사본 저장 (기존 카메라 경로와 같은 순서·메시지).
- 일괄 사진: 출처 `gallery`, 원본 다운로드 없음. 칸 배정은 저장 전에 확정, 저장 후에는 칸을 바꾸지 않음.
- 미리보기 캡처 대체 경로 JPEG 품질 0.92.
- 카메라는 화면을 닫거나 라우트가 바뀌면 반드시 끈다(`track.stop()`).

## Review Focus

1. **카메라 권한 거부·카메라 없음**: 오류 안내 후 화면이 닫히고 기존 칸별 촬영은 그대로 동작. → Task 3 확인.
2. **셔터 연타**: 저장 대기열이 순서대로 처리되고 사진이 섞이거나 빠지지 않음. → Task 3 확인(3회 연속 클릭 → 3장, 칸 앞·뒤·왼쪽).
3. **일괄에서 같은 고정 칸 중복 선택**: 저장 버튼 비활성 + 안내. → Task 1 테스트, Task 2 확인.
4. **일괄 사진 중 깨진 파일**: 나머지는 저장되고 실패 장수를 알림. → Task 2 확인.
5. **연속 촬영 중 뒤로 가기**: 카메라 꺼짐(스트림 트랙 `readyState === 'ended'`). → Task 3 확인.

---

### Task 1: 칸 배정 규칙

**Files:** Create `js/core/slots.js`, `tests/slots.test.mjs`

**Interfaces — Produces:**
- `emptyFixedSlots(photos: {slot}[]) -> string[]` — `FIXED_SLOTS` 중 `photos`에 없는 칸, 순서 유지.
- `assignBatch(files: {lastModified:number}[], photos: {slot}[]) -> { order: number[], slots: string[] }` — `order`는 `lastModified` 오름차순 정렬한 원래 인덱스(같으면 원래 순서), `slots[i]`는 정렬 후 i번째 파일의 칸: 빈 고정 칸을 차례로, 남으면 `'extra'`.
- `duplicateFixedSlots(slots: string[]) -> string[]` — 두 번 이상 나온 고정 칸(`'extra'` 제외), 처음 나온 순서.

- [ ] **Step 1: 실패 테스트**
  - `emptyFixedSlots([{slot:'rear'},{slot:'extra'}])` → `['front','left','right','dash','wheel']`
  - `assignBatch([{lastModified:30},{lastModified:10},{lastModified:20}], [{slot:'front'}])` → `{ order:[1,2,0], slots:['rear','left','right'] }`
  - 8장, 사진 없음 → slots `['front','rear','left','right','dash','wheel','extra','extra']`
  - 같은 `lastModified` 두 장 → 원래 순서 유지
  - `duplicateFixedSlots(['front','extra','front','extra','rear'])` → `['front']`; 중복 없으면 `[]`
- [ ] **Step 2:** `npm test` → FAIL (모듈 없음)
- [ ] **Step 3:** 구현 (`FIXED_SLOTS`는 `names.js`에서 import)
- [ ] **Step 4:** `npm test` → 전부 pass
- [ ] **Step 5:** Commit `feat: 사진 칸 배정 규칙`

---

### Task 2: 공통 저장 함수 + 한 번에 올리기

**Files:** Modify `js/views/photos.js`, `index.html`(확인 화면 CSS)

**Interfaces:**
- Consumes: Task 1 함수 전부
- Produces (`photos.js` 내부): `savePhoto({ stage, slot, source, file, replace?, ms? }) -> Promise<boolean>` — 기존 `addPhoto`의 파일 처리 부분(원본 다운로드 → 사본 → `putPhoto` → 교체 시 옛 사진 삭제 → 첫 카메라 다운로드 확인)을 옮긴 것. `extraIndex`는 저장 시점의 `photos`로 계산하고, 저장 성공 시 지역 `photos` 목록에 추가해 연속 호출에서도 번호가 이어진다. 성공하면 true, 오류는 토스트 후 false. 다시 그리기는 호출한 쪽이 한다.
- `mountPhotos(container, trip)` 반환값은 정리 함수 그대로.

- [ ] **Step 1:** `addPhoto`를 `savePhoto` 사용으로 바꾸고, 기존 t6 브라우저 확인 스크립트로 회귀 확인(1/6, 교체, 깨진 파일, 용량 부족, 추가 사진, 모두 저장).
- [ ] **Step 2:** 각 구역 제목 아래 버튼 두 개 `[연속 촬영]`(primary), `[한 번에 올리기]`. 연속 촬영은 Task 3 전까지 "준비 중" 토스트.
- [ ] **Step 3:** 한 번에 올리기: `<input type=file accept="image/*" multiple>` → `assignBatch` → 확인 화면(모달): 행마다 미리보기(object URL, 닫을 때 해제), 칸 `<select>`(고정 6칸 + 추가), 이미 사진이 있는 고정 칸은 옵션에 "(교체)" 표시. `duplicateFixedSlots`가 비어 있지 않으면 저장 버튼 비활성 + "같은 칸을 두 장이 골랐습니다: 앞". [저장] → 정렬 순서대로 `savePhoto`(출처 `gallery`, 기존 사진 있는 고정 칸이면 `replace`) → 진행 표시 "3/8 저장 중" → 끝나면 "n장 저장" 또는 "n장 저장, m장 실패" 토스트 → 다시 그리기.
- [ ] **Step 4: 브라우저 확인** (헤드리스 스크립트)
  - 빈 운행에 3장(서로 다른 lastModified) 올리기 → 확인 화면 기본 칸 앞·뒤·왼쪽 → 저장 → 제목 `3/6`.
  - 두 번째 행을 '앞'으로 바꾸기 → 저장 버튼 비활성, 안내 문구.
  - 정상 2장 + 깨진 1장 → "2장 저장, 1장 실패".
  - `npm test` 전부 pass.
- [ ] **Step 5:** Commit `feat: 사진 한 번에 올리기`

---

### Task 3: 연속 촬영 카메라

**Files:** Create `js/views/camera.js`; Modify `js/views/photos.js`, `index.html`(카메라 CSS), `sw.js`(파일 목록에 `js/views/camera.js`, `js/core/slots.js` 추가, `CACHE`는 아직 배포 전이므로 `taksong-v1` 유지)

**Interfaces:**
- Produces: `openCamera({ title: string, nextLabel: () => string|null, onShot: (blob: Blob) => Promise<void> }) -> Promise<void>` — 전체 화면 카메라. `nextLabel()`이 현재 안내 문구(예: `'인수 · 앞 (1/6)'`)를 돌려준다. 셔터 → 사진 Blob을 얻어 `onShot`을 대기열에 넣고(직렬 처리) 바로 안내를 갱신. 닫히면(완료, 뒤로 가기, 오류) 트랙을 멈추고 resolve.
- 사진 얻기: `ImageCapture`가 있으면 `takePhoto()`, 실패하거나 없으면 `<video>` 프레임을 캔버스에 그려 `toBlob('image/jpeg', 0.92)`.
- 스트림 요청: `{ video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } }, audio: false }`.
- 권한 거부 등 오류: 토스트 "카메라를 열 수 없습니다. 크롬 사이트 설정에서 카메라를 허용하거나 칸을 눌러 한 장씩 찍으세요." 후 닫기.
- 라우트 변경 시: `app.js`가 `.viewer`, `.modal-back`을 지우므로 카메라 화면은 `.viewer camera` 클래스를 쓰고, 화면이 DOM에서 빠지면 트랙을 멈춘다(`MutationObserver` 또는 `hashchange` 리스너).
- photos.js 연결: [연속 촬영] → 시작 시점의 `emptyFixedSlots`로 큐를 만들고, 셔터마다 큐의 앞 칸(비면 `'extra'`)으로 `savePhoto({ source:'camera', file: blob(File로 감싸기, 이름 'camera.jpg', type image/jpeg) })`. 안내: 큐 남으면 `${단계} · ${칸} (${n}/${총})`, 다 쓰면 `${단계} · 추가 사진`. [건너뛰기]는 큐 앞 칸 제거. 닫히면 다시 그리기.
- 화면 구성: 미리보기 `<video playsinline muted autoplay>` 전체, 위 안내 띠, 아래 [건너뛰기] [셔터(원형 큰 버튼)] [완료], 셔터 옆 마지막 사진 미리보기, "저장 중 n" 표시.

- [ ] **Step 1:** 헤드리스 Chrome에 `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` 추가.
- [ ] **Step 2:** 구현.
- [ ] **Step 3: 브라우저 확인**
  - 빈 운행에서 [연속 촬영] → 안내 "인수 · 앞 (1/6)" → 셔터 3번 빠르게 → 대기열 처리 후 앞·뒤·왼쪽 3장, 출처 camera, 다운로드 폴더에 원본 3개.
  - [건너뛰기] 1번 → 안내가 "인수 · 계기판"이 아니라 오른쪽 다음으로 넘어감 확인(오른쪽 건너뛰고 계기판).
  - 남은 칸 다 찍은 뒤 안내 "추가 사진", 셔터 → 추가1.
  - 연속 촬영 중 `history.back()` → 카메라 화면 사라지고 트랙 `ended`.
  - `getUserMedia`를 거부하도록 패치 → 오류 토스트, 화면 닫힘.
  - `npm test` 전부 pass, sw 테스트가 새 js 파일 누락을 잡지 않음.
- [ ] **Step 4:** Commit `feat: 연속 촬영 카메라`
