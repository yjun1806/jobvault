---
name: application-update
description: 지원 기록에 사용자가 적은 소식(받은 메일, 통화, 면접 일정, 결과)을 읽어 단계, 다음 일정, 기록, 결과를 채운다. 화면의 「무슨 일이 있었나요?」나 「이 지원에 1차 면접 잡혔어」 같은 말에 쓴다.
jobvault:
  kind: helper
  label: 지원 기록 채우기
  needs: []
---

# 지원 기록 채우기

먼저 `jobvault-data` 스킬을 읽는다. 데이터는 `pnpm -s jv`로만 쓴다.

사용자는 지원 과정에서 생긴 일을 짧게 적는다. 메일을 통째로 붙여 넣기도 한다. 이 스킬은 그 글을 읽어 지원 기록의 칸으로 옮긴다. 사용자가 칸을 하나하나 채우지 않게 하는 것이 목적이다.

## 순서

1. 지원 기록 `data/applications/<A-id>.json`을 읽는다. 공고(`jobId`)와 회사 파일도 읽어 맥락을 잡는다.
2. 사용자가 적은 글에서 사실만 뽑는다.

| 글에 있는 것 | 칸 |
|-------------|----|
| 지원했다, 지원서를 냈다 | `stage: "applied"`, `appliedAt`(날짜가 없으면 오늘) |
| 서류 통과, 서류 검토 중 | `stage: "screening"` |
| 과제 안내 | `stage: "assignment"`, `next: {"what":"과제 제출","due":<마감일>}` |
| 면접 일정 | `stage: "interview"`, `stageNote`(1차 면접 등), `next: {"what":"1차 면접 14:00","due":<날짜>}` |
| 오퍼 | `stage: "offer"`, 조건은 `stageNote`에 짧게 |
| 탈락, 철회, 오퍼 수락이나 거절, 연락 없음 | `stage: "closed"`, `result: {"outcome":…,"at":…,"stageReached":<닫기 전 단계>,"reason":…,"offer":…}` |
| 지원 경로(원티드 지원하기, 추천 등), 담당자 이름, 적은 희망 연봉 | `channel`, `contact`, `expectedSalary` |

   - 날짜는 오늘(`date +%F`)을 기준으로 YYYY-MM-DD로 바꾼다. 「다음 주 화요일」처럼 정확하지 않으면 계산하고, 요일이 맞는지 다시 본다.
   - 지난 일정이 끝났으면 `next`를 다음 일정으로 바꾸거나 `null`로 둔다.
3. `events`에 이번 일을 한 줄로 더한다. 기존 기록은 그대로 두고 뒤에 붙인다. `at`은 지금 시각, `title`은 무슨 일인지 한 문장, `note`는 날짜, 장소, 준비물처럼 나중에 찾을 사실. 메일 원문을 통째로 옮기지 않는다. `tone`은 통과와 오퍼는 `success`, 일정 안내는 `info`, 탈락은 `danger`, 그 밖은 `neutral`.
4. 한 번에 쓴다.

```bash
echo '{"stage":"interview","stageNote":"1차 면접","next":{"what":"1차 면접 14:00, 판교 본사","due":"2026-12-12"},"events":[…기존 기록…,{"at":"2026-12-05T18:20:00+09:00","title":"1차 면접 안내를 받았다","note":"12월 12일 14:00, 판교 본사 3층. 포트폴리오 지참","tone":"info"}]}' | pnpm -s jv app set A-0003
```

5. 결과가 나와 `closed`가 됐고 `retro`가 비어 있으면 `retrospective` 스킬대로 회고 초안도 쓴다(화면 실행에서는 확인 없이 쓰고, 「초안」이라고 `improve` 첫 줄에 적지 않는다. 사용자가 화면에서 고친다).

## 지키는 것

- 글에 없는 사실을 만들지 않는다. 시간이 없으면 시간을 적지 않는다.
- 사람이 적어 둔 `stageNote`, `events`, `retro`를 지우지 않는다.
- 글이 이 지원과 상관없어 보이면(다른 회사 이름 등) 아무것도 쓰지 않고 실행 기록에 이유를 남긴다.
