---
name: prep-application
description: 지원 기록 하나의 지원 준비 메모를 만든다. 공고 요건과 내 이력을 맞춰 강조할 경험, 부족한 점과 답할 방법, 면접에서 회사에 물을 것을 prep 칸에 쓴다. 화면의 「지원 준비 만들기」나 「이 지원 준비 도와줘」 같은 말에 쓴다.
jobvault:
  kind: helper
  label: 지원 준비 돕기
  needs: []
---

# 지원 준비 돕기

먼저 `jobvault-data` 스킬을 읽는다. 데이터는 `pnpm -s jv`로만 쓴다.

지원 기록 하나를 정해 놓고, 이 공고에 무엇을 내세우고 무엇을 조심할지 세 목록으로 정리한다. 면접 질문 전체를 만드는 `interview-prep`과 다르다. 이 스킬은 지원서를 내기 전후에 보는 짧은 메모다.

## 읽는 것

- 지원 기록 `data/applications/<A-id>.json`: 대상. 이미 `prep`이 있으면 읽고 새로 만든다.
- 연결된 공고 `data/jobs/<J-id>.json`(`jobId`가 null이면 없음): `requirements`, `preferred`, `duties`, `hiring`, 적합도 근거 `fit.reasons`와 `fit.gaps`
- 회사 `data/companies/<companyId>.json`: 하는 일, `askInInterview`, 장단점
- 내 이력 `data/profile/`(`me.json`, `career.json`, `preferences.json`)
- 기본 이력서 `data/resumes/`: 낸 이력서 사본이 지원 폴더에 있으면 그것을 먼저 본다

## 만드는 것

| 칸 | 내용 | 개수 |
|----|------|------|
| `strengths` | 공고 요건과 내 경험의 짝. 「요건: 경험」 한 줄씩. 이력에 있는 경험만 | 3~6 |
| `weaknesses` | 요건에 비해 부족한 점과, 면접에서 어떻게 답할지 한 줄씩. `fit.gaps`를 바탕으로 | 0~5 |
| `questions` | 면접에서 내가 회사에 물을 것. 회사의 `askInInterview`를 이 공고에 맞게 고쳐 쓰고, 공고와 조사에서 빈 곳을 더한다 | 3~6 |

## 쓰는 법

세 칸과 `at`(지금 시각, `date +%Y-%m-%dT%H:%M:%S%z`를 `+09:00` 꼴로)만 쓴다. 다른 칸은 건드리지 않는다.

```bash
echo '{"prep":{"strengths":["…"],"weaknesses":["…"],"questions":["…"],"at":"2026-12-06T09:30:00+09:00"}}' | pnpm -s jv app set A-0003
```

쓴 뒤 `pnpm -s check`를 통과시킨다.

## 지키는 것

- 사실은 이력(`profile/`, 이력서)에 있는 것만 쓴다. 없는 경험, 숫자, 직함을 지어내지 않는다. 짝을 못 찾은 요건은 `weaknesses`로 보낸다.
- 공고나 이력 파일이 없거나 비어 있으면 있는 재료만으로 쓰고, 부족하면 해당 칸을 빈 배열로 둔다. 재료가 전혀 없으면 쓰지 않고 실행 기록에 이유를 남긴다.
- 문장은 짧은 한국어로 쓴다. 가운뎃점(·)을 쓰지 않는다. 범위는 `3~5`처럼 쓴다.
- 지원 기록의 단계, 기록(`events`), 회고 같은 다른 칸을 바꾸지 않는다.
