---
name: find-jobs
description: 켜 둔 공고 조사 스킬(source-*)을 차례로 돌려 새 공고를 찾고, 적합도를 매기고, 출퇴근 시간까지 잰다. 「새 공고 찾아 줘」, 「원티드랑 그룹바이에서 찾아 줘」라고 하거나 화면에서 공고 찾기를 누르면 쓴다.
jobvault:
  kind: helper
  label: 공고 찾기
  needs: []
---

# 공고 찾기(묶음)

먼저 `jobvault-data` 스킬을 읽는다. 데이터는 `pnpm -s jv`로만 쓴다.

## 순서

1. **조건 읽기**: `data/profile/preferences.json`(직무, 경력 범위, 기술, 지역, 원격, 고용 형태, 피할 것)과 `data/profile/me.json`, `data/profile/career.json`.
   - 찾는 조건이 없으면 멈추고 「먼저 처음 설정에서 찾는 조건을 적어 주세요」라고 알린다.
2. **어디서 찾을지**:
   - 버튼 실행이면 프롬프트에 적힌 스킬만 돈다.
   - 대화로 시작했으면 사용자가 말한 사이트, 말하지 않았으면 `data/sources.json`에서 켜진 `source-*` 스킬을 돈다.
   - 켜진 것이 없으면 사용자에게 묻는다(대화일 때).
3. **실행 기록**: 대화로 시작했으면 `pnpm -s jv run start --task find-jobs --agent <claude-code|codex> --skills <쉼표로>`로 시작한다. 버튼 실행이면 이미 시작돼 있다.
4. **사이트마다**: 그 스킬의 `SKILL.md`를 읽고 따른다.
   - 시작할 때 `jv run step <id> --skill <이름> --status running`.
   - 끝나면 `--status done --added <새로 만든 수> --updated <출처 추가나 seen 수>`.
   - 실패하면 `--status failed --note "이유"`를 남기고 다음 사이트로 넘어간다. 한 사이트가 막혀도 전체를 멈추지 않는다.
5. **적합도**: 이번에 새로 만든 공고(`created`, `created-possible-duplicate`)마다 `job-fit` 스킬로 점수를 매긴다.
6. **출퇴근**: 새 공고의 회사 중 주소가 있고 `commute`가 빈 곳은 `commute` 스킬로 잰다. 너무 많으면(10곳 넘게) 적합도 높은 순으로 10곳만 하고, 나머지는 실행 기록에 적는다.
7. **끝내기**: `pnpm -s check` 통과 → `pnpm -s jv run finish <id>`.
8. **보고**(대화일 때): 사이트별 건수, 적합도 상위 3건, 중복 후보, 실패한 곳과 이유를 짧게 알린다.

## 지키는 것

- **조건에 안 맞는 공고는 더하지 않는다.** 직무가 다르거나, 경력 범위 밖(하한이 `experienceRange.max`보다 큰 것)이거나, 고용 형태가 다른 것, `avoid`에 걸리는 것이다. 애매하면 더하고 적합도에서 낮게 매긴다.
- **한 사이트에서 공고는 최근 것부터 많아야 50건까지만 읽는다.** 사람이 보는 속도로 읽는다.
- **이미 본 공고(`seen`)의 내용은 다시 고치지 않는다.**
- **같은 공고 처리는 `jv job add`가 한다.** 직접 비교해서 따로 합치지 않는다.
