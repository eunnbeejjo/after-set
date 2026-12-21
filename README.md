# After Set · 테니스 크리스마스 송년회

경기부터 애프터 파티까지 하나의 게임처럼 즐기는 모바일 웹앱 (2026.12.26, 6인).
참가자 각자 자기 폰으로 접속하고, 점수·추첨·공개가 모든 폰에 실시간으로 반영됩니다.

## 처음 설정 (Supabase)

1. [supabase.com](https://supabase.com)에서 새 프로젝트를 만듭니다 (무료 플랜으로 충분).
2. 대시보드 → **SQL Editor**에서 [`supabase/schema.sql`](supabase/schema.sql) 전체를 붙여넣고 실행합니다.
3. 이어서 [`supabase/seed.sql`](supabase/seed.sql)을 실행합니다. 이벤트 하나와 참가자 6명이 만들어집니다.
4. **Project Settings → API Keys**에서 Project URL과 Publishable key를 복사합니다.
5. `.env.example`을 `.env.local`로 복사하고 값을 채웁니다.
6. 앱 실행 → 설정 탭 → 운영자 PIN `0000`으로 로그인 → **운영자 PIN 변경**, 참가자 이름 수정, 입금 계좌 입력.

이미 `schema.sql`을 실행한 DB라면 [`supabase/migrations/002_rsvp.sql`](supabase/migrations/002_rsvp.sql)만 SQL Editor에서 한 번 실행하세요 (참석 응답·입금 확인·정산 안내 추가, 기존 데이터 유지).
결제 증빙(영수증 사진) 기능은 [`004_receipts.sql`](supabase/migrations/004_receipts.sql) → [`005_receipt_shares.sql`](supabase/migrations/005_receipt_shares.sql)(영수증별 입금자 확인) → [`006_receipts_by_anyone.sql`](supabase/migrations/006_receipts_by_anyone.sql)(누구나 올리기·영수증별 계좌) → [`007_share_confirm.sql`](supabase/migrations/007_share_confirm.sql)(입금했어요 → 받은 사람 확인 2단계) 순서로 한 번씩 실행하면 켜집니다. 사진은 폰에서 압축해 비공개 테이블에 저장되고, 입장한 사람만 RPC로 볼 수 있어요.
계정별 방문 횟수는 [`008_visits.sql`](supabase/migrations/008_visits.sql)을 한 번 실행하면 집계됩니다. 화면에는 표시하지 않고 `participants.visits` 컬럼에 쌓이므로, 필요하면 SQL Editor에서 직접 조회하세요.

## 실행

Node 20.19+ 필요 (Vite 8). nvm 사용 시 `nvm use 24`.

```bash
npm install
npm run dev      # 개발 서버 (같은 Wi-Fi의 폰에서 보려면 npm run dev -- --host)
npm run build    # dist/ 생성
```

### 배포 (Vercel)

저장소를 Vercel에 연결하고 Environment Variables에 `.env.local`과 같은 세 값을 넣으면 됩니다. 빌드 명령 `npm run build`, 출력 폴더 `dist`.

## 기능

| 탭 | 내용 |
|----|------|
| 입장 준비 | 입금 확인 전에는 이 화면만: 일정·장소, 참석 응답(테니스·파티·단톡방·차량), 정산(코트비+캔볼 ÷ 테니스 참석자)·입금 계좌. 운영자가 입금 확인하면 전체 메뉴가 열림 |
| 홈 | 아바타 선택 → 개인 PIN 입력(첫 입장 시 설정), 다음 경기 안내, 참가 정보 보기·수정 |
| 경기 | 테니스 참석자만 자동 대진(혼복2+남복1 / 라운드), 출전 균등·파트너 반복·연속 출전 최소화, 운영자 수정·확정, 점수 입력 |
| 랭킹 | 승률 → 득실차, 동률 공동 순위, 점수 수정 시 즉시 재계산 |
| 선물 | 선물 번호 등록 → 서버에서 본인 제외 배정을 한 번에 확정 → 상자 오픈 애니메이션으로 순차 공개 |
| 미션 | 6개 미션 무작위 비공개 배정, 애프터 파티에서 전체 공개 + 성공/실패 체크 |
| 시상 | 코트의 지배자상(최다승) 자동 선정, 나머지 5개 상 익명 투표(본인 제외), 디지털 상장 |
| 설정 | 이벤트 이름·날짜·시간·장소·비용·입금 계좌, 참석·입금 현황표, 참가자 이름·성별·아바타, PIN 초기화, 운영자 PIN 변경, 게임 데이터 초기화 |

## 보안 구조

- **public 스키마**(누구나 읽기): 이벤트, 참가자, 대진·점수, 공개된 선물. 직접 쓰기는 RLS로 막혀 있고 모든 변경은 RPC 함수로만 합니다.
- **private 스키마**(API 비노출): PIN 해시(bcrypt), 세션 토큰, 선물 배정 원본, 미션 배정, 투표 원본.
- PIN·운영자 권한 확인, 선물 완전순열, 미션 배정은 전부 서버(`security definer` 함수)에서 처리합니다.
- 미션은 본인 것만, 전체 결과는 공개 후에만 조회됩니다. 투표는 본인 투표와 참여 인원 수만 보이고, 발표 후에도 득표 수만 공개됩니다.
- PIN 5회 오류 시 5분 잠금. 세션은 3일 후 만료.
- 아직 PIN을 정하지 않은 아바타는 먼저 누른 사람이 PIN을 정할 수 있습니다. 행사 시작 때 각자 바로 입장하게 하고, 문제가 생기면 운영자가 PIN을 초기화하세요.

## 다른 모임에서 재사용

`seed.sql`의 slug·제목·날짜·참가자를 바꿔서 다시 실행하고, 그 모임용 배포의 `VITE_EVENT_SLUG`를 새 slug로 지정하면 됩니다. 이벤트끼리 데이터는 섞이지 않습니다.

## 스타일

Tailwind CSS v4 (`@tailwindcss/vite`). 색·폰트·도트 그림자·애니메이션은 `src/index.css`의 `@theme` 토큰으로 정의되어 있어 `bg-santa`, `text-pine`, `shadow-px-lg`, `animate-pop`, `font-title`처럼 씁니다. 여러 화면에서 반복되는 도트 부품(`.card`, `.btn`, `.btn-red`, `.btn-ghost`, `.btn-sm`, `.tile`, `.list-row`, `.admin-box`)과 선물 상자·눈 배경만 같은 파일에 컴포넌트 클래스로 남겨뒀습니다.

## 코드 위치

- `supabase/schema.sql` — 테이블, RLS, RPC 함수
- `supabase/seed.sql` — 이벤트·참가자 초기 데이터
- `src/lib/api.ts` — Supabase 호출 (테이블 읽기 + RPC)
- `src/store.ts` — 앱 상태, 실시간 구독, 재연결 시 따라잡기
- `src/lib/schedule.ts` — 대진 생성/검증
- `src/lib/ranking.ts` — 순위 계산
- `src/data/defaults.ts` — 미션·상 목록
- `src/screens/*` — 탭별 화면
