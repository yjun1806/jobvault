# 조사 스킬 쓰는 법

사이트 하나에 스킬 하나다. 새 사이트는 `.agents/skills/source-<사이트>/` 폴더 하나를 더하면 화면의 조사 소스 목록에 저절로 나타난다. 내 컴퓨터에서만 쓸 스킬이나 고친 판은 `.agents/skills.local/` 에 두면 git에 올라가지 않는다. 같은 이름의 고친 판은 조사 설정의 「고친 판 승인」에서 승인한 뒤에만 원본 대신 쓰인다.

## 폴더

```
.agents/skills/source-<사이트>/
├── SKILL.md            # 앞머리 + 에이전트가 따를 순서
└── scripts/            # (있으면) 사이트를 읽는 스크립트. 한 줄 JSON을 낸다
    └── login-check.ts  # (로그인이 필요한 사이트만) {"status":"ok"|"login_required"}
```

## SKILL.md 앞머리

```yaml
---
name: source-wanted              # 폴더 이름과 같다. 소문자, 숫자, 하이픈
description: 원티드에서 내 조건에 맞는 개발 공고를 찾아 jobvault에 더한다.
jobvault:
  kind: source                   # source(공고) | company(회사 조사) | helper
  label: 원티드                   # 화면에 보일 이름
  summary: 원티드에서 내 조건에 맞는 공고를 찾습니다.  # 조사 소스 화면에 보일 한 줄(사람이 읽는 말로)
  site: https://www.wanted.co.kr # 로그인 창을 열 때 쓰는 주소
  needs: [browser]               # browser, login 중 필요한 것
  loginCheck: scripts/login-check.ts   # needs에 login이 있을 때만
---
```

## 본문에 담을 것

1. 먼저 `jobvault-data` 스킬을 읽으라는 한 줄.
2. **조건을 검색으로 옮기는 법**: `data/profile/preferences.json`의 직무, 경력, 지역을 그 사이트의 검색어와 거르기로 어떻게 바꾸는지.
3. **목록 읽는 법**: 어느 주소를 열고, 무엇을 읽고, 몇 건까지 읽는지(최근 것부터 많아야 50건). 스크립트가 있으면 실행 예시와 결과 모양.
4. **공고 하나 읽는 법**: 상세 페이지에서 직무명, 회사, 경력, 고용 형태, 지역, 원격, 연봉, 기술, 요약, 자격 요건, 우대, 마감을 어디서 읽는지.
5. **jv로 더하기**: `source.skill`, `site`, `url`, `postingId`를 채운 `pnpm -s jv job add` 예시.
6. **안 될 때**: 스크립트가 고장 나면 `.agents/skills.local/`로 복사해 고쳐 쓰고, 원본은 고치지 않으며 커밋하지 않는다. 고칠 수 없으면 대화 실행에서 사람이 하듯 브라우저로 직접 한다(화면 버튼 실행에서는 사이트가 정해진 읽기 스크립트만 쓸 수 있다). 그래도 안 되면 실행 기록에 `failed`와 이유를 남긴다.

## 지킬 것

- 사람이 보는 속도로 읽는다. 사이트가 막는 대량 수집, 공개하지 않은 내부 API 호출, 봇 확인(CAPTCHA) 우회를 하지 않는다. 막히면 멈추고 이유를 남긴다.
- 로그인, 비밀번호, 인증 코드는 받지도 입력하지도 않는다. 로그인이 필요하면 사람이 ego lite 창에서 직접 한다.
- 읽은 것만 쓴다. 비어 있는 칸은 비워 둔다.
- 브라우저는 ego lite(`ego-browser nodejs`)를 추천한다. 스크립트는 `ego-browser nodejs` 에 표준 입력으로 스크립트를 넘기고, 결과는 표준 출력과 표준 오류 둘 다에서 찾는다(`.agents/skills/commute/scripts/naver-route.ts` 참고).
