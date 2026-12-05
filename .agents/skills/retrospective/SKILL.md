---
name: retrospective
description: 끝난 지원(탈락, 철회, 오퍼)의 회고 초안을 만든다. 어디까지 갔는지, 낸 이력서, 공고 요건, 기록을 보고 잘된 것, 고칠 것, 다음에 적용할 것을 정리한다. 「이 지원 회고 써 줘」라고 할 때 쓴다.
jobvault:
  kind: helper
  label: 지원 회고
  needs: []
---

# 지원 회고

먼저 `jobvault-data` 스킬을 읽는다.

## 순서

1. 지원 기록 `data/applications/<A-id>.json`을 읽는다. `stage`가 `closed`이고 `result`가 있어야 한다. 없으면 사용자에게 결과를 먼저 적어 달라고 한다.
2. 낸 이력서 사본, 공고의 자격 요건, 기록(`events`), 결과 이유(`result.reason`)를 본다.
3. 초안을 만든다:
   - `worked`: 통과한 단계에서 통한 것(근거와 함께)
   - `improve`: 떨어진 단계의 원인 후보. 확실하지 않으면 「후보」라고 쓴다
   - `lessons`: 다음 지원에 그대로 쓸 수 있는 규칙(예: 「필수 기술이 하나라도 없으면 적합도를 50 아래로」)
4. 사용자에게 보여 주고 확인을 받은 뒤 쓴다(대화일 때). 이미 `retro`가 있으면 사람이 쓴 것을 지우지 않고 뒤에 더한다.

```bash
echo '{"retro":{"worked":["…"],"improve":["…"],"lessons":["…"]}}' | pnpm -s jv app set A-0003
```

`lessons`는 `job-fit` 스킬이 다음 적합도를 매길 때 읽는다.
