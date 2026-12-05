---
name: interview-prep
description: 지원 기록 하나를 보고 면접 예상 질문과 답 준비 메모를 만든다. 낸 이력서 사본, 공고, 회사 조사, 지난 회고를 함께 읽는다. 「파도페이 면접 준비해 줘」라고 할 때 쓴다.
jobvault:
  kind: helper
  label: 면접 준비
  needs: []
---

# 면접 준비

먼저 `jobvault-data` 스킬을 읽는다.

## 읽는 것

- 지원 기록 `data/applications/<A-id>.json`: 단계, 기록(`events`), 낸 서류(`documents`)
- 낸 이력서 사본 `data/applications/<A-id>/<파일>`: 면접관이 보는 것은 이 판이다. 지금의 이력서가 아니다
- 공고 `data/jobs/<J-id>.json`: 자격 요건, 우대, 하는 일
- 회사 `data/companies/<id>.json`: 하는 일, `askInInterview`, 장단점
- 다른 지원의 회고(`retro`): 지난 면접에서 막힌 것

## 만드는 것

1. **예상 질문 8개에서 12개**: 낸 이력서의 경력과 성과마다 「왜, 어떻게, 결과를 어떻게 쟀나」, 공고 요건 중 내 경험이 약한 것, 회사 사업과 관련된 것.
2. **질문마다 답의 뼈대**: 이력서에 있는 사실만으로. 없는 경험을 지어내지 않는다. 약한 부분은 「경험이 없다고 말하고 비슷한 경험으로 잇는다」처럼 방향만 준다.
3. **내가 물을 것**: 회사의 `askInInterview`와 조사에서 빈 곳.

## 쓰는 곳

지원 기록의 `events`에 「면접 준비 메모」를 하나 더하고, 질문 목록은 `note`에 넣는다. 다음 할 일이 비었으면 `next`를 면접 일정으로 채운다.

```bash
pnpm -s jv app set A-0001 --file /tmp/app-patch.json
```

`events`는 통째로 덮어쓰므로, 기존 기록을 읽어 뒤에 붙인 배열을 넘긴다.
