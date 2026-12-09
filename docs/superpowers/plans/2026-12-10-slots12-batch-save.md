# 사진 칸 12개 · 원본 한꺼번에 저장 · 운행 정보 먼저 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사진 칸을 12개로 바꾸고, 카메라 원본을 앱에 보관했다가 한 번에 내려받게 하고, 새 운행은 정보 입력 화면부터 열리게 한다.

**Architecture:** 칸 순서·라벨은 `js/core/names.js`, 칸 배정·예전 칸 처리는 `js/core/slots.js`(순수, node:test). 원본 보관은 IndexedDB 버전 2의 새 저장소 `originals`(`js/db.js`). 화면은 `js/views/photos.js`, `js/views/trip.js`, `js/views/trips.js`. 브라우저 확인은 scratchpad의 CDP 스크립트.

**Tech Stack:** 빌드 없는 ES 모듈, IndexedDB, node:test, 헤드리스 크롬 CDP.

**Spec:** `docs/design.html` 9-2절.

## Global Constraints

- 고정 칸 순서(키): `front, frontLeft, left, leftFrontWheel, leftRearWheel, rearLeft, rear, rearRight, right, rightRearWheel, rightFrontWheel, frontRight`
- 라벨: 앞, 왼쪽앞측면, 왼쪽, 왼쪽앞바퀴휠, 왼쪽뒷바퀴휠, 왼쪽뒷측면, 뒤, 우측뒷측면, 우측, 우측뒷바퀴휠, 우측앞바퀴휠, 우측앞측면 (파일 이름에 쓰이므로 띄어쓰기 없음)
- 예전 키 라벨 유지: `dash` 계기판, `wheel` 휠, `right`는 이제 우측(예전 오른쪽 사진도 우측 칸으로 보임 — 같은 키)
- 외부 서버 없음. 원본은 백업 ZIP에 넣지 않는다.
- 파일을 바꾸면 `sw.js`의 `CACHE`를 올린다. 줄바꿈 LF.

## Review Focus

- 예전 DB(버전 1)에 사진·운행이 있는 폰에서 업그레이드: 데이터가 남고 `originals`가 생겨야 한다. → Task 2 브라우저 확인.
- 예전 칸(dash, wheel) 사진이 화면에서 사라지지 않아야 한다. → Task 1 `splitPhotos` 테스트.
- 다운로드가 막혀도 원본을 잃지 않아야 한다: [안 보여요]면 원본 유지. → Task 3 브라우저 확인.
- 원본 보관 실패(공간 부족) 시 바로 내려받기로 대체. → Task 3 코드.
- 사진 교체·삭제 시 그 원본만 지워지고 다른 원본은 남아야 한다. → Task 3 브라우저 확인.

---

### Task 1: 칸 12개 (names, slots)

**Files:** Modify `js/core/names.js`, `js/core/slots.js`, `tests/names.test.mjs`, `tests/slots.test.mjs`

**Interfaces:**
- Produces: `FIXED_SLOTS` (12개, 위 순서), `SLOT_LABELS`(새 키 + dash, wheel, extra), `slotLabel(photo)` → 추가면 `추가N`, 아니면 라벨; `splitPhotos(stagePhotos)` → `{ fixed: Map<slot, photo>, extras: photo[] }` (FIXED_SLOTS에 없는 칸은 extras, savedAt 순)

- [ ] 테스트: FIXED_SLOTS 길이 12와 순서; 파일 이름 `..._인수_왼쪽앞바퀴휠.jpg`; 예전 `dash` 스탬프 `계기판` 유지; emptyFixedSlots/assignBatch가 새 순서; splitPhotos가 dash·wheel을 extras로.
- [ ] 실패 확인 → 구현 → `npm test` 통과 → 커밋 `feat: 사진 칸 12개`

### Task 2: 원본 저장소 (db.js)

**Files:** Modify `js/db.js`

**Interfaces:**
- Produces: `DB_VERSION = 2`, 저장소 `originals` (keyPath `id` = 사진 id, index `tripId`), 레코드 `{ id, tripId, fileName, blob, createdAt }`.
  `putOriginal(rec)`, `listOriginals(tripId)` (createdAt 순), `deleteOriginals(ids)`, `countOriginalsByTrip()` → `Map<tripId, n>`.
  `deletePhoto(id)`와 `deleteTrip(id)`는 같은 트랜잭션에서 해당 원본도 지운다.
- 업그레이드는 `oldVersion < 1`이면 기존 저장소 생성, `< 2`면 `originals` 생성.

- [ ] 브라우저 확인(t13): 버전 1 DB를 만든 뒤 앱을 열어 운행이 남고 `originals` 저장소가 생기는지. 커밋 `feat: 원본 임시 보관 저장소`

### Task 3: 사진 화면 (photos.js, trips.js, trip.js 삭제 문구)

- 카메라 사진: `putOriginal` 먼저, 실패하면 `downloadBlob`으로 대체 + 토스트. 그다음 사본.
- 교체·삭제: `deletePhoto`가 원본도 지움. 삭제 확인 문구는 원본 보관 중이면 "아직 휴대폰에 저장하지 않은 원본도 지워집니다".
- [휴대폰에 저장 (원본 N장)] (원본 있을 때만, primary): 300ms 간격 다운로드 → chooseBox "Download 폴더에 N장이 들어왔나요?" [들어왔어요] → `deleteOriginals`; [안 보여요] → 자동 다운로드 허용 안내, 원본 유지.
- `checkDownloadOnce`와 찍을 때 다운로드 제거. 첫 실행 안내 문구 수정(app.js).
- 연속 촬영 끝 토스트: `N장 저장. 다 찍으면 [휴대폰에 저장]을 누르세요`.
- 표시: `n/12`, 예전 칸 사진은 추가 줄. 한 번에 올리기 칸 선택 목록은 12칸.
- 운행 목록: `원본 N장 미저장` 표시. 운행 삭제 확인에 미저장 장수.
- [ ] 브라우저 확인(t13): 연속 촬영 3장 → 다운로드 0개, 버튼 "원본 3장" → 저장 → 다운로드 3개 → [안 보여요]면 3장 유지 → 다시 [들어왔어요]면 0장; 사진 하나 삭제 시 그 원본만 삭제. 커밋 `feat: 원본을 모아 한 번에 휴대폰에 저장`

### Task 4: 운행 정보 먼저 (trip.js, db.js newTrip)

- `newTrip`이 `infoDone: false`를 넣는다. `infoDone === false`면 입력 화면: 제목 "운행 정보 입력", 운행 정보 + 금액 + 순수익 요약, [다음: 사진 찍기]. 차량번호 비면 confirmBox "차량번호가 없으면 사진 파일 이름이 '번호미상'이 됩니다. 계속할까요?". 누르면 `infoDone = true` 저장 후 상세 화면.
- `infoDone`이 없는 예전 운행은 상세 화면.
- [ ] 브라우저 확인(t13): 새 운행 → 입력 화면, 사진 구역 없음 → 번호 입력 → 다음 → 사진 구역 보임. 커밋 `feat: 새 운행은 운행 정보부터`

### Task 5: 마무리

- `sw.js` CACHE `taksong-v2`, README.html 사진·저장 설명 갱신, `npm test`, 최종 리뷰, 푸시.
