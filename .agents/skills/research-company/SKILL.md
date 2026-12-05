---
name: research-company
description: 회사 하나 또는 관심 공고의 회사들을 조사해 성장성, 평판, 복지 판단과 근거, 출처, 출퇴근 시간을 채운다. 「숲메디 조사해 줘」, 「관심 회사 조사해 줘」라고 하거나 화면에서 회사 조사를 누르면 쓴다.
jobvault:
  kind: helper
  label: 회사 조사
  needs: []
---

# 회사 조사(묶음)

먼저 `jobvault-data` 스킬을 읽는다.

## 대상 고르기

- 회사를 지정했으면 그 회사(`data/companies/<id>.json`).
- 아니면 `triage`가 `interested`인 공고의 회사 중 `researchedAt`이 비었거나 30일이 지난 곳. 많으면 적합도 높은 공고의 회사부터 5곳.

## 순서(회사마다)

1. 실행 기록: 대화로 시작했으면 `jv run start --task research-company`. 버튼 실행이면 이미 있다.
2. **로그인 확인**: 켜진 회사 조사 스킬 중 `needs`에 `login`이 있는 것은 먼저 `node .agents/skills/<스킬>/scripts/login-check.ts`를 돌린다.
   - `login_required`면 대화일 때는 사용자에게 「ego lite에서 ○○에 로그인해 주세요」라고 하고 기다린다. 버튼 실행이면 그 스킬을 `failed`(이유: 로그인 필요)로 남기고 건너뛴다.
3. 켜진 회사 조사 스킬(`company-public`, `company-jobplanet`, `company-blind` 등)을 차례로 따른다. 각 스킬은 읽은 내용을 메모로 돌려준다. 파일에 바로 쓰지 않는다.
4. **종합해서 한 번에 쓴다**: 아래 필드를 채워 `jv company upsert`.
   - `summary`: 무엇을 만드는 회사인지 한두 문장
   - `industry`, `size`(직원 수와 기준일), `funding`, `founded`, `address.text`, `homepage`
   - `verdicts.growth`, `verdicts.reputation`, `verdicts.benefits`: `value`(good, ok, weak, unknown), `why`(한 줄 근거), `sourceUrls`(근거 주소. 판단을 내렸으면 하나 이상)
   - `pros`, `cons`: 리뷰에 자주 나오는 장단점을 한 줄 요약으로. 원문을 옮기지 않는다
   - `askInInterview`: 조사로 풀리지 않은 것, 면접에서 물어볼 것
   - `sources`: 읽은 페이지(제목, 주소, 본 날, 어느 스킬)
   - `researchedAt`: 지금 시각
5. 주소가 생겼고 `commute`가 비었으면 `commute` 스킬로 출퇴근 시간을 잰다.
6. 끝: `pnpm -s check` 통과, `jv run finish`.

## 판단 기준

| 판단 | good | ok | weak |
| --- | --- | --- | --- |
| 성장성 | 최근 2년 안에 투자 유치나 매출, 사용자 성장이 출처로 확인된다 | 정보가 엇갈리거나 정체 | 인원 감축, 사업 축소, 자금 문제 보도 |
| 평판 | 리뷰 평점이 높고 최근 리뷰도 좋다 | 엇갈림 | 최근 리뷰에서 같은 문제가 반복된다 |
| 복지 | 근무 형태, 장비, 교육 지원이 구체적으로 확인된다 | 일부만 확인 | 확인된 것이 거의 없거나 나쁜 쪽 |

확인할 출처가 없으면 `unknown`으로 두고 `why`에 무엇이 없었는지 적는다.
