// 회사 채용 페이지 하나를 사람이 보듯 읽는다(읽기 전용, ego lite). career-list.ts, career-detail.ts 가 실패했을 때의 대체 경로다.
// 열 수 있는 곳은 jobvault에 이미 기록된 채용 페이지와 같은 사이트뿐이다:
//   회사 채용 사이트 목록(watchlist.json)의 채용 페이지와 찾은 주소, 채용 페이지 스킬로 더한 공고의 출처 주소.
//   그린하우스, 레버처럼 여러 회사가 같이 쓰는 사이트는 회사 이름 경로까지 같아야 한다.
//   node .agents/skills/source-career-pages/scripts/career-read.ts --url <채용 페이지나 공고 주소> [--max-chars 20000]
// 결과(표준 출력 한 줄 JSON): {"ok":true,"url":"…","title":"…","text":"…","truncated":false,"links":[{"text":"…","href":"…"}]}
//   실패: {"ok":false,"status":"login_required"|"blocked"|"failed","message":"…"}
// 직군 탭이나 「더 보기」를 누르지 않는다. 그런 화면은 링크로 나온 주소를 하나씩 연다
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dataRoot } from '../../../../src/core/store.ts'
import { parseReadArgs, ruleFromRecorded, runReader } from '../../../../src/shared/webRead.ts'

function readJson(path: string): unknown {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null }
}

// jobvault에 기록된 채용 사이트 주소들
export function recordedCareerUrls(root: string): string[] {
  const out: string[] = []
  const watch = readJson(join(root, 'watchlist.json')) as { companies?: { careersUrl?: string | null; suggestedUrl?: string | null }[] } | null
  for (const c of watch?.companies ?? []) out.push(...[c.careersUrl, c.suggestedUrl].filter((x): x is string => typeof x === 'string'))
  const jobs = join(root, 'jobs')
  if (existsSync(jobs)) {
    for (const f of readdirSync(jobs).filter((x) => /^J-\d{4,}\.json$/.test(x))) {
      const j = readJson(join(jobs, f)) as { sources?: { skill?: string; url?: string }[] } | null
      for (const s of j?.sources ?? []) if (s.skill === 'source-career-pages' && typeof s.url === 'string') out.push(s.url)
    }
  }
  return out
}

if (import.meta.main) {
  const argv = process.argv.slice(2)
  const parsed = parseReadArgs(argv)
  const rule = parsed.ok ? ruleFromRecorded(parsed.args.url, recordedCareerUrls(dataRoot())) : null
  if (parsed.ok && !rule) {
    console.log(JSON.stringify({ ok: false, status: 'blocked', message: 'jobvault에 기록된 채용 페이지와 같은 사이트가 아닙니다. 회사 채용 사이트 목록에 먼저 더해 주세요' }))
    process.exit(1)
  }
  runReader('채용 페이지', rule ?? { hosts: [] }, argv)
}
