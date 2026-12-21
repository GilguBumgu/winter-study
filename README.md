# 겨울방학 공부 관리

2026-12-30 ~ 2027-02-28 겨울·봄방학 동안 인강 커리큘럼, 강의 진도·성취도, 날짜별 계획, 공부시간을 한 화면에서 보고 체크하는 개인용 웹앱(PWA).
서버 없이 브라우저 `localStorage`에만 저장한다.

## 실행

```bash
npm install
npm run dev        # 개발 서버 http://localhost:5173
npm run build      # 타입 검사 + 배포용 빌드(dist/)
npm run preview    # 빌드 결과 확인(서비스 워커 포함) http://localhost:4173
```

## 배포 (Vercel)

1. 이 저장소를 GitHub에 푸시
2. vercel.com → Add New → Project → 저장소 선택
3. Framework Preset: **Vite** (자동 인식). Build Command `npm run build`, Output `dist` 그대로 → Deploy
4. 아이패드 Safari에서 배포 주소 열기 → 공유 → **홈 화면에 추가**

## 구조

| 파일 | 역할 |
|---|---|
| `src/data/seed.ts` | 강좌·학사일정·모의고사·교재·할 일 기준 데이터(2026-12-21 확인값). 첫 실행 때 localStorage로 복사 |
| `src/storage.ts` | 저장 계층(localStorage). 동기화를 붙일 땐 이 파일만 교체 |
| `src/lib/schedule.ts` | 날짜 유형(등교일·방학·일요일·설·학기)과 요일별 시간표 블록 |
| `src/lib/planner.ts` | 강의 자동 배치, 일요일 보충, 우선순위 재배치, 3/24 범위 보호 |
| `src/lib/stats.ts` | 진도율·계획 대비·주간 달성률·연속 달성일·학평 준비율 |
| `src/lib/progressUpdate.ts` | 진도 JSON 붙여넣기 업데이트 |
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

## 기기 간 동기화

- 서버: Supabase(영어 숙제 앱과 같은 프로젝트)의 `ws_sync` 테이블. 처음 한 번 `supabase/winter-study-sync.sql`을 SQL Editor에서 실행.
- 앱: 설정 → 기기 간 동기화 → "이 기기 데이터로 동기화 시작" → 다른 기기에서 QR/코드로 연결.
- 변경은 1초 뒤 업로드, 다른 기기엔 Realtime broadcast로 알림(실패해도 15초 확인·앱 복귀 시 확인).
- 동시에 고친 경우 3-way 병합(`src/lib/merge.ts`): 강의 체크·세션·할 일은 합치고, 같은 칸 충돌만 마지막으로 올린 기기 값을 따름.
