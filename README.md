# 오늘의 발견 ✦

경제부터 우주, 심리, 역사, 기술까지 — 12개 주제의 지식 카드를 가볍게 탐험하는 개인 지식 포털.
빌드 도구·서버·DB 없이 돌아가는 정적 웹사이트입니다. 카드 1만 개까지 늘려도 가볍게 돌도록 데이터를 잘게 나눠 필요할 때만 불러옵니다.

## 기능
- **오늘의 발견 100**: 날짜마다 100개씩, 한 바퀴 돌 때까지 겹치지 않음 (이전/다음 100개로 넘겨보기)
- 주제(카테고리)별 목록 + 더 보기, 키워드 검색
- 카드 상세: **세부 지식**(하위 카드), **연결된 지식**(관련 카드), 상위 주제 이동, ← 이전 카드
- ♡ 북마크(이 기기 localStorage), 무작위 발견, 주소 `#d123`으로 카드 바로 열기
- ⚑ 틀린 내용 신고 → GitHub 이슈로 접수
- 앱 설치(PWA) + 한 번 본 카드는 오프라인에서도 열림

## 구조
```
content/categories.json  카테고리
content/<slug>.jsonl     카드 원본 (카테고리별, 한 줄에 카드 1개) ← 글은 여기만 수정
scripts/build.js         content → data/ 조각 생성 + 검사
data/                    앱이 읽는 조각 (직접 고치지 말 것, build.js가 만듦)
  meta.json              카테고리·개수 (첫 화면에 항상)
  day/N.json             하루 100개 목록
  cat/<slug>/P.json      카테고리 목록 60개씩
  card/B.json            카드 본문 50개 묶음 (열 때만)
  search.json            검색 인덱스 (처음 검색할 때만)
js/app.js                화면 로직
tools/gen/import.js      새 카드 묶음 넣기 (형식 검사·중복 제거·id 부여)
tools/gen/lint.js        AI 없이 하는 1차 검수 규칙
tools/gen/review.js      검수 대기열·표본 뽑기·상태 변경
tests/buttons.js         모든 버튼 자동 점검 (Playwright)
```

## 자주 쓰는 명령
```
node scripts/build.js            # 콘텐츠 바꾼 뒤 반드시 실행
node scripts/serve.js            # http://localhost:8000 에서 보기
npm test                         # 버튼 전부 눌러보기 (데스크톱+휴대폰 동시, 약 9초)
node tools/gen/import.js new.tsv # 새 카드 추가
node tools/gen/review.js         # 검수 대기열 (위험한 카드부터)
```
> data/를 fetch로 읽기 때문에 index.html을 파일로 직접 열면 안 되고, 로컬 서버나 배포 주소로 열어야 합니다.

## 카드 형식 (content/*.jsonl)
```json
{"id":"d116","cat":"경제·돈","emoji":"📈","title":"제목","summary":"한 줄 요약","body":"본문","more":"조금 더 알아보기",
 "tags":["태그"],"parent":"d120","status":"new"}
```
- `id`는 한번 정하면 바꾸지 않기 (북마크가 id로 저장됨). import.js가 자동으로 붙입니다.
- `parent`: 상위 주제 카드 id → 상위 카드에 '세부 지식'으로 자동 연결
- `status`: `new` 검수 전 · `ai-checked` AI 검수 · `fixed` AI 수정 · `flagged` 확인 필요 · `verified` 사람 확인

## 검수 방법
[docs/review.md](docs/review.md) 참고.

## 배포
main에 push하면 `.github/workflows/pages.yml`이 검사 후 자동 배포합니다. 주소: https://thd051130-crypto.github.io/m/
PR마다 `.github/workflows/test.yml`이 모든 버튼을 눌러보고, 실패하면 스크린샷을 남깁니다.

## 휴대폰에 앱으로 설치
- 안드로이드 Chrome: 메뉴(⋮) → **앱 설치** / 아이폰 Safari: 공유 → **홈 화면에 추가**
