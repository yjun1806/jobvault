// 조사의 기계 단계. 버튼 실행(서버)과 대화 실행(스킬)이 같은 이 명령을 쓴다. 에이전트 없이 ego lite로 돈다.
//
//   node scripts/research.ts find-jobs --run RUN-…    켠 공고 소스마다 수집기(scripts/collect.ts)를 돌려 대기열(data/inbox)을 채운다
//   node scripts/research.ts update-jobs --run RUN-… [--ids J-0001,J-0002]
//                                                    내 공고를 다시 읽는다(scripts/refresh.ts)
//
// 정렬과 사이트당 새 공고 수는 data/settings.json 의 search 를 따른다(조사 설정 화면에서 고른다).
// 검색 인자가 없거나 찾는 조건이 바뀐 소스는 건너뛰고 결과의 queryNeeded 에 적는다. 에이전트가 jv source query 로 정한 뒤 다시 돌린다.
// 수집 스크립트가 없는 소스(리멤버 등)는 manual 에 적는다. 에이전트가 스킬 문서대로 직접 읽는다.
//
// 결과(표준 출력 한 줄 JSON):
//   find-jobs:   {"ok":true,"task":"find-jobs","collected":[{"skill":"source-wanted","read":8,"listed":50,"failed":0}],"queryNeeded":[],"manual":["source-remember"],"failed":[…]}
//   update-jobs: {"ok":true,"task":"update-jobs","refresh":{…scripts/refresh.ts 결과…}}
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { dataRoot, abs } from '../src/core/store.ts'
import { listSkills } from '../src/core/skills.ts'
import { currentPrefsKey } from '../src/core/prefsKey.ts'

const ROOT = process.cwd()
const task = process.argv[2]
const { values } = parseArgs({ args: process.argv.slice(3), options: { run: { type: 'string' }, ids: { type: 'string' } } })
const fail = (message: string): never => {
  console.log(JSON.stringify({ ok: false, message }))
  process.exit(1)
}
if (task !== 'find-jobs' && task !== 'update-jobs') fail('node scripts/research.ts find-jobs|update-jobs --run RUN-…')
const runArgs = values.run ? ['--run', values.run] : []
const root = dataRoot()

// 자식 스크립트의 진행 줄(표준 오류)은 그대로 흘려보낸다. 결과(표준 출력 마지막 JSON 줄)만 모은다
function runScript(file: string, args: string[], timeoutMs: number): Record<string, unknown> {
  const r = spawnSync(process.execPath, [file, ...args], { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024 })
  const last = `${r.stdout ?? ''}`.trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? ''
  try { return JSON.parse(last) as Record<string, unknown> } catch { return { ok: false, message: `결과를 읽지 못했습니다(종료 코드 ${r.status})` } }
}

if (task === 'update-jobs') {
  const res = runScript(join(ROOT, 'scripts', 'refresh.ts'), [...runArgs, ...(values.ids ? ['--ids', values.ids] : [])], 60 * 60_000)
  // 출퇴근도 에이전트 없이 잰다(길찾기 시간, 선로와 걷는 길 모양)
  const commute = runScript(join(ROOT, 'scripts', 'commute.ts'), runArgs, 120 * 60_000)
  console.log(JSON.stringify({ ok: res.ok !== false, task, refresh: res, commute }))
  process.exit(0)
}

// find-jobs
const read = <T>(rel: string): T | null => (existsSync(abs(root, rel)) ? (JSON.parse(readFileSync(abs(root, rel), 'utf8')) as T) : null)
const sources = read<{ skills?: Record<string, { enabled?: boolean; query?: { prefsKey: string } | null }> }>('sources.json')
const settings = read<{ search?: { sort?: string; limitPerSite?: number } }>('settings.json')
const sort = settings?.search?.sort === 'popular' ? 'popular' : 'latest'
const limit = String(settings?.search?.limitPerSite ?? 30)
const key = currentPrefsKey(root)

const enabled = listSkills(ROOT).filter((x) => x.kind === 'source' && sources?.skills?.[x.name]?.enabled)
const collected: { skill: string; read: number; listed: number; failed: number }[] = []
const queryNeeded: string[] = []
const manual: string[] = []
const failed: { skill: string; message: string }[] = []
for (const sk of enabled) {
  if (!existsSync(join(sk.dir, 'scripts', 'list.ts'))) { manual.push(sk.name); continue }
  if (sources?.skills?.[sk.name]?.query?.prefsKey !== key) { queryNeeded.push(sk.name); continue }
  const res = runScript(join(ROOT, 'scripts', 'collect.ts'), ['--skill', sk.name, ...runArgs, '--limit', limit, '--sort', sort], 40 * 60_000)
  if (res.ok === false) failed.push({ skill: sk.name, message: String(res.message ?? res.step ?? '수집 실패') })
  else collected.push({ skill: sk.name, read: Number(res.read ?? 0), listed: Number(res.listed ?? 0), failed: Array.isArray(res.failed) ? res.failed.length : 0 })
}
console.log(JSON.stringify({ ok: true, task, collected, queryNeeded, manual, failed }))
