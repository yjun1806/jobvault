// 공고 업데이트 때 다시 읽을 출처 고르기. scripts/refresh.ts 와 화면의 미리 보기(jv todo)가 같은 규칙을 쓴다.
// 순서: 관심 → 지원 중 → 마감 임박(7일) → 나머지. 24시간 안에 확인한 출처는 건너뛴다.
// 분류 전(new)이고 60일 지난 공고는 7일에 한 번만. 한 번에 출처 80곳까지
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type * as s from '../shared/schema/index.ts'
import { readJson } from './store.ts'
import { loadJobs } from './ops.ts'
import { isOpen } from '../shared/jobState.ts'

export const REFRESH_MAX = 80
const HOUR = 60 * 60 * 1000

export type RefreshTarget = { job: s.Job; src: s.JobSource }

export function refreshTargets(root: string, ids: string[] | null = null, now = Date.now()): { targets: RefreshTarget[]; left: number } {
  const wanted = ids && ids.length ? new Set(ids) : null
  const appsDir = join(root, 'applications')
  const activeJobs = new Set(existsSync(appsDir)
    ? readdirSync(appsDir).filter((f) => /^A-\d+\.json$/.test(f)).map((f) => readJson(join(appsDir, f)) as { jobId?: string | null; stage?: string }).filter((a) => a.stage !== 'closed' && a.jobId).map((a) => a.jobId!)
    : [])
  const rank = (j: s.Job) => {
    if (j.triage === 'interested') return 0
    if (activeJobs.has(j.id)) return 1
    const d = j.deadline.date ? (Date.parse(j.deadline.date) - now) / (24 * HOUR) : Infinity
    return d <= 7 ? 2 : 3
  }
  const due = (j: s.Job, x: s.JobSource) => {
    if (wanted) return true
    if (!x.open) return false
    const age = x.checkedAt ? now - Date.parse(x.checkedAt) : Infinity
    const old = j.triage === 'new' && now - Date.parse(j.createdAt) > 60 * 24 * HOUR
    return age > (old ? 7 * 24 * HOUR : 24 * HOUR)
  }
  const jobs = loadJobs(root)
    .filter((j) => (wanted ? wanted.has(j.id) : j.mergedInto === null && j.triage !== 'skipped' && isOpen(j)))
    .sort((a, b) => rank(a) - rank(b))
  const all = jobs.flatMap((j) => j.sources.filter((x) => due(j, x)).map((src) => ({ job: j, src })))
  return { targets: all.slice(0, REFRESH_MAX), left: Math.max(0, all.length - REFRESH_MAX) }
}
