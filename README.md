# Rime — 겨울방학 공부 관리

2026-12-30 ~ 2027-02-28 겨울·봄방학 동안 인강 커리큘럼, 강의 진도·성취도, 날짜별 계획, 공부시간을 한 화면에서 보고 체크하는 개인용 웹앱(PWA).
기본은 브라우저 `localStorage`에 저장하고, 원하면 Firebase(Firestore)로 여러 기기를 실시간 동기화한다.

## 실행

```bash
npm install
npm run dev        # 개발 서버 http://localhost:5173
npm run build      # 타입 검사 + 배포용 빌드(dist/)
npm run preview    # 빌드 결과 확인(서비스 워커 포함) http://localhost:4173
npm test           # 타이머·외부 연결 테스트(Vitest, 한국 시간대)
```

## 배포 (GitHub Pages)

`main`에 푸시하면 GitHub Actions가 빌드해 https://gilgubumgu.github.io/winter-study/ 에 올린다. 아이패드 Safari에서 열고 공유 → **홈 화면에 추가**.

## 구조

| 파일 | 역할 |
|---|---|
| `src/data/seed.ts` | 강좌·학사일정·모의고사·교재·할 일 기준 데이터(2026-12-21 확인값). 첫 실행 때 localStorage로 복사 |
| `src/storage.ts` | 저장 계층(localStorage). 동기화를 붙일 땐 이 파일만 교체 |
| `src/lib/schedule.ts` | 날짜 유형(등교일·방학·일요일·설·학기)과 요일별 시간표 블록 |
| `src/lib/planner.ts` | 강의 자동 배치, 일요일 보충, 우선순위 재배치, 3/24 범위 보호 |
| `src/lib/stats.ts` | 진도율·계획 대비·주간 달성률·연속 달성일·학평 준비율 |
| `src/lib/progressUpdate.ts` | 진도 JSON 붙여넣기 업데이트 |
| `public/univinfo/*.json` | 대학별 상세 조사. 매일 예약 작업이 추가. 고친 뒤 `node scripts/univinfo.mjs index` |
| `pwa/sw.js` | 오프라인용 서비스 워커(빌드 때 캐시 이름에 빌드 시각을 넣어 `dist/sw.js`로 생성) |

## 진도 업데이트 JSON

설정 → 가져오기에 붙여 넣으면 변경 내역(이전 → 이후)을 보여 주고, 확인을 눌러야 반영된다.

```json
{
  "checkedAt": "2026-12-21T11:50:00+09:00",
  "source": "megastudy",
  "courses": [{ "id": "jnb-master", "doneLectures": 23, "sitePercent": 24, "endDate": "2026-12-31" }],
  "releases": [{ "id": "ksr-frame-dokjak", "released": true, "totalLectures": 20 }]
}
```

강좌 id: `kickoff-algebra` `kickoff-calc1` `kickoff-stat` `idea-algebra` `idea-calc1` `idea-stat` `kgsj4-algebra` `kgsj4-calc1` `kgsj4-stat` `jnb-master` `crossout` `seasonzero` `ajg-start` `ajg-real-concept` `ksr-origin` `ksr-frame-dokjak` `ksr-frame-lit` `ydj-chongron` `runner`

사이트 자동 로그인·스크래핑은 일부러 넣지 않았다(공개 API 없음, 비밀번호 저장 위험).

## 글꼴

구름 산스 Bold(© 구름, SIL OFL 1.1), SUIT Regular·SemiBold(© SUNN, SIL OFL 1.1) — `public/fonts`에 포함(오프라인 사용).

## 기기 간 동기화 (Firebase)

1. Firebase 콘솔에서 프로젝트 생성 → Firestore Database 만들기(위치 `asia-northeast3`, 프로덕션 모드)
2. 규칙 탭에 `firebase/firestore.rules` 내용을 붙여 넣고 게시(앱 설정 화면에서도 복사 가능)
3. 프로젝트 설정 → 웹 앱 추가 → 나온 `firebaseConfig`를 앱 설정 → 기기 간 동기화에 붙여 넣기
4. "이 기기 데이터로 동기화 시작" → 다른 기기는 QR/링크로 연결(링크에 설정이 같이 들어 있음)

- 문서 위치: `spaces/{sha256(동기화 코드)}`. 코드를 모르면 읽을 수 없고 목록 조회는 막혀 있다.
- 변경은 트랜잭션으로 올리고(`rev` +1), 다른 기기는 실시간 구독으로 받는다. 동시에 고치면 3-way 병합(`src/lib/merge.ts`).
- 로컬 테스트: `cd firebase && npx firebase-tools@14 emulators:start --only firestore --project demo-ws`, 브라우저 localStorage `winter-study:fb-emulator`=`127.0.0.1:8080`.

## 외부 연결 (캘린더 AI · Claude)

`inbox/{sha256(코드)}/items`에 문서를 하나 만들면 앱이 받아 반영한다(설정에서 '검토 후 반영'으로 바꿀 수 있음). 형식은 설정 → 외부 연결 → "AI에게 줄 안내문 복사".

- `calendar`: 일정 추가·수정·삭제 → 겹치는 공부 블록을 빼고 오늘 이후 계획을 다시 짬
- `news`(배송·교재 입고·선생님 소식), `todo`, `progress`(진도 업데이트 JSON과 같은 형식)
- Firebase가 없을 땐 `#/inbox?type=calendar&d=<JSON>` 링크로도 넣을 수 있다.
