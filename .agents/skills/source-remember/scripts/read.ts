// 리멤버 커리어의 공고 목록이나 공고 하나를 읽는다(읽기 전용, ego lite).
// 열 수 있는 곳은 career.rememberapp.co.kr 의 /job/postings(목록, 검색)와 /job/posting/<숫자>(공고)뿐이다. 받은 제안(/offers)은 열지 않는다(열면 「읽음」으로 바뀐다).
//   node .agents/skills/source-remember/scripts/read.ts --search 프론트엔드[,React]    낱말 검색(쉼표로 여럿)
//   node .agents/skills/source-remember/scripts/read.ts --url https://career.rememberapp.co.kr/job/posting/350630
// 결과(표준 출력 한 줄 JSON): {"ok":true,"url":"…","title":"…","text":"…","truncated":false,"links":[{"text":"…","href":"…/job/posting/…"}]}
//   실패: {"ok":false,"status":"login_required"|"blocked"|"failed","message":"…"}
// 누르기, 입력, 지원, 저장을 하지 않는다. 로그인 화면이 나오면 login_required 로 끝난다
import { runReader, type ReadRule } from '../../../../src/shared/webRead.ts'

export const RULE: ReadRule = { hosts: ['career.rememberapp.co.kr'], paths: [/^\/job\/postings\/?$/, /^\/job\/posting\/\d+\/?$/], loginButton: true }

// 검색 주소: 검색창에 낱말을 넣었을 때 사이트가 만드는 주소와 같은 모양(SKILL.md, 2026-12-05 확인)
export function searchUrl(words: string[]): string {
  const search = { includeAppliedJobPosting: false, leaderPosition: false, organizationType: 'all', applicationType: 'all', keywords: words }
  return `https://career.rememberapp.co.kr/job/postings?search=${encodeURIComponent(JSON.stringify(search))}`
}

if (import.meta.main) {
  runReader('리멤버', RULE, process.argv.slice(2), (argv) => {
    const i = argv.indexOf('--search')
    if (i < 0) return { ok: true, argv }
    const words = (argv[i + 1] ?? '').split(',').map((w) => w.trim()).filter(Boolean)
    if (words.length === 0 || words.length > 5 || words.some((w) => w.length > 50)) return { ok: false, message: '--search 에 쉼표로 이은 낱말(다섯 개, 각 50자 안)을 주세요' }
    return { ok: true, argv: [...argv.slice(0, i), ...argv.slice(i + 2), '--url', searchUrl(words)] }
  })
}
