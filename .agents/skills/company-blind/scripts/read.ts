// 블라인드 페이지 하나를 읽는다(읽기 전용, ego lite). 열 수 있는 곳은 www.teamblind.com 의 /kr/ 아래뿐이다.
//   node .agents/skills/company-blind/scripts/read.ts --search <회사 이름>
//   node .agents/skills/company-blind/scripts/read.ts --url https://www.teamblind.com/kr/company/<회사>/reviews [--max-chars 20000]
// 결과(표준 출력 한 줄 JSON): {"ok":true,"url":"…","title":"…","text":"…","truncated":false,"links":[{"text":"…","href":"…"}]}
//   실패: {"ok":false,"status":"login_required"|"blocked"|"failed","message":"…"}
// 누르기, 입력, 글쓰기를 하지 않는다. 로그인 화면이 나오면 login_required 로 끝난다
import { runReader, type ReadRule } from '../../../../src/shared/webRead.ts'

export const RULE: ReadRule = { hosts: ['www.teamblind.com'], paths: [/^\/kr(\/|$)/], loginButton: true }

if (import.meta.main) {
  runReader('블라인드', RULE, process.argv.slice(2), (argv) => {
    const i = argv.indexOf('--search')
    if (i < 0) return { ok: true, argv }
    const q = (argv[i + 1] ?? '').trim()
    if (!q || q.length > 100) return { ok: false, message: '--search 에 100자 안의 회사 이름을 주세요' }
    return { ok: true, argv: [...argv.slice(0, i), ...argv.slice(i + 2), '--url', `https://www.teamblind.com/kr/search/${encodeURIComponent(q)}`] }
  })
}
