---
name: resume-import
description: 올린 이력서 파일(PDF, Word, 마크다운, 텍스트)을 읽어 경력, 프로젝트, 학력, 자격으로 나눠 data/profile/career.json 에 채운다. 「이력서로 이력 채워 줘」라고 하거나 화면에서 이력 채우기를 누르면 쓴다.
jobvault:
  kind: helper
  label: 이력 채우기
  needs: []
---

# 이력서로 이력 채우기

먼저 `jobvault-data` 스킬을 읽는다.

## 순서

1. `data/resumes/*/resume.json`에서 `isSource: true`인 판을 고른다. 없으면 날짜가 가장 최근인 판.
2. 그 폴더의 원본 파일을 읽는다. PDF는 에이전트의 파일 읽기 도구로 읽는다. 읽을 수 없는 형식이면 사용자에게 텍스트로 붙여 달라고 한다(대화일 때).
3. 내용을 나눈다:
   - `experiences`: 회사, 역할, 기간(YYYY-MM), 고용 형태, 한 줄 요약, 성과(한 줄씩, 숫자는 이력서에 적힌 그대로), 기술
   - `projects`: 개인, 팀, 학교, 오픈 소스 프로젝트
   - `education`, `certifications`
4. 이미 `career.json`이 있으면 덮어쓰기 전에 다른 점을 확인한다. 사람이 고친 흔적(`updatedBy: user`)이 있으면 바꾸지 말고 사용자에게 무엇이 다른지 알린다(버튼 실행이면 실행 기록에 남긴다).
5. 저장: 전체를 JSON으로 만들어 `jv`로 쓴다. 메타 필드는 빼고 내용만 준다.

```bash
pnpm -s jv profile set career --file /tmp/career.json
```

6. `me.json`의 `years`(경력 연수)와 `skills`가 비었으면 같이 채운다(`jv profile set me`). 이미 있으면 그대로 둔다.

## 지키는 것

- 이력서에 없는 내용을 더하지 않는다. 기간이 불분명하면 연도만 아는 만큼 적고, 모르면 `period`를 비우지 말고 사용자에게 묻는다(대화일 때).
- 숫자를 다듬거나 키우지 않는다.
