# jobvault 구직관리

내 에이전트가 공고를 찾고 정리하는, 내 컴퓨터에만 남는 취업 준비 도구.

신입 취업 준비, 이직, 다시 시작하는 구직 모두에 씁니다. 공고 조사와 회사 조사는 내 컴퓨터에 깔린 에이전트(Claude Code 또는 Codex CLI)가 하고, 모든 기록은 이 폴더의 `data/`에 JSON 파일로 남습니다. 서버도 계정도 없습니다.

- **클론해서 쓰는 템플릿**입니다. 설치형 패키지가 아닙니다.
- **내 데이터는 내 것**입니다. jobvault는 아무것도 밖으로 보내지 않습니다. `data/`는 git에 올라가지 않습니다.
- **기여는 받지 않습니다.** 내 컴퓨터에서는 화면이든 스킬이든 마음대로 고쳐 쓰세요. 고친 것을 이 저장소로 보내지는 않습니다.

## 시작하기

필요한 것: [Node.js](https://nodejs.org) 22.18 이상, git. 에이전트로 조사하려면 [Claude Code](https://docs.claude.com/claude-code) 또는 [Codex CLI](https://github.com/openai/codex) 중 하나가 구독 계정으로 로그인돼 있어야 합니다(Claude는 Max나 Ultra, Codex는 ChatGPT 유료 요금제). API 키로는 실행하지 않고, 처음 설정에서 로그인 상태를 먼저 확인합니다. 공고와 회사 조사, 출퇴근 시간 재기에는 [ego lite](https://lite.ego.app) 브라우저가 있어야 합니다. 설치는 [docs/ego-lite.md](docs/ego-lite.md)를 보세요.

```bash
git clone https://github.com/yjun1806/jobvault.git
cd jobvault
./jobvault
```

macOS는 Finder에서 `jobvault.command`, Windows는 `jobvault.cmd`를 두 번 눌러도 됩니다. 처음이면 필요한 것을 설치하고 화면을 준비한 뒤 브라우저를 엽니다. 이미 켜져 있으면 창만 다시 엽니다.

가상 데이터로 먼저 둘러보려면 `./jobvault --demo`.

## 쓰는 흐름

1. **처음 설정**: 나에 대해, 이력서, 찾는 공고(직무, 경력 범위, 지역, 원격, 출퇴근 출발지), 조사할 사이트.
2. **공고 찾기**: 조사 소스에서 「공고 찾기」를 누르고 에이전트를 고릅니다. 찾는 대로 화면에 바로 나타납니다.
3. **고르기**: 공고마다 관심, 보류, 제외. 같은 공고가 여러 사이트에 있으면 한 줄로 합쳐집니다.
4. **회사 조사**: 공개 정보, 잡플래닛, 블라인드로 성장성, 평판, 복지를 봅니다. 로그인이 필요한 곳은 ego lite에서 직접 로그인합니다.
5. **지원 관리**: 지원 기록마다 낸 이력서 판이 사본으로 남고, 단계를 끌어 옮기며, 결과와 회고를 적습니다.
6. **지도**: 출발지에서 회사까지 출퇴근 시간을 네이버 지도 길찾기로 재서 지도에 찍습니다.

화면 대신 이 폴더에서 에이전트를 직접 띄워 말로 시켜도 됩니다. 「그룹바이에서 새 공고 찾아 줘」, 「숲메디 조사해 줘」, 「파도페이 면접 준비해 줘」. 결과는 같은 파일로 남고, 화면을 열어 두면 바로 보입니다.

## 업데이트

```bash
git pull
```

새 사이트 스킬, 화면 개선, 규격 변경이 모두 이걸로 들어옵니다. `data/`는 git에 없으니 충돌하지 않습니다. 스킬을 고쳐 쓰려면 `.agents/skills.local/<이름>/`에 두세요. 같은 이름이면 원본보다 먼저 쓰이고, `git pull`과 충돌하지 않습니다.

## 데이터와 개인정보

| 무엇 | 어디로 가나 |
| --- | --- |
| 프로필, 이력, 이력서, 지원 기록, 메모 | `data/` 안에만 |
| 에이전트에게 주는 것 | 에이전트가 `data/profile/`을 읽습니다. 그 에이전트의 모델 서비스로는 그 에이전트의 정책대로 전달됩니다 |
| 조사 사이트 | 검색어(직무, 지역)와 페이지 요청뿐 |
| 지도 | 지도 타일 요청(OpenFreeMap), 길찾기 검색어(출발지 역과 회사 주소, 네이버 지도) |
| 로그인 정보 | ego lite 안에만. jobvault와 에이전트는 받지 않습니다 |

로컬 서버는 `127.0.0.1`에만 붙고, 다른 웹사이트가 보내는 요청을 거절합니다.

## 데이터 형식

`data/`의 파일은 `schema/*.schema.json` 규격을 따릅니다. 에이전트는 `pnpm jv`로만 데이터를 쓰고, 쓰기 전에 검사를 받습니다. 직접 고쳤다면 `pnpm check`로 확인하세요.

```
data/
├── profile/        me.json, career.json, preferences.json
├── resumes/        CV-0001/ (resume.json + 원본 파일)
├── jobs/           J-0001.json …
├── companies/      <회사 id>.json …
├── applications/   A-0001.json …, A-0001/ (낸 서류 사본)
├── runs/           실행 기록과 로그
├── watchlist.json  채용 페이지를 지켜볼 회사
├── sources.json    켜 둔 조사 소스, 로그인 확인 결과
└── settings.json
```

## 고쳐 쓰기

- 화면: `src/web/` (React). 화면만 고칠 때는 `./jobvault`를 켜 둔 채 `pnpm dev:web`.
- 서버: `src/server/`, 데이터 규격과 검사: `src/shared/`, `src/core/`.
- 스킬: `.agents/skills/`. 새 조사 스킬 쓰는 법은 [docs/writing-skills.md](docs/writing-skills.md).
- 검사: `pnpm test`, `pnpm typecheck`, `pnpm check`.

## 라이선스

MIT
