// 오늘 화면의 순수 계산: 하루 고정 공고 고르기, 지원할 공고(마감 순)
import type { Application, Job } from './types.ts'
import { isOpen } from '../../shared/jobState.ts'

// 하루에 분류하려고 고르는 공고 수
export const DAILY_PICKS = 10
// 마감이 이 일수 안이면 「지원할 공고」를 맨 위로 올린다
export const URGENT_DAYS = 3
export const PICKS_PREFIX = 'jobvault.todayPicks.'

type PickJob = Pick<Job, 'id' | 'triage' | 'fit' | 'sources' | 'mergedInto'>

// 분류 전이고 열린 공고를 적합도 높은 순으로 limit건(적합도 없음은 맨 뒤, 같으면 id 순)
export function topUnsorted(jobs: readonly PickJob[], limit = DAILY_PICKS): string[] {
  return jobs
    .filter((j) => j.mergedInto === null && j.triage === 'new' && isOpen(j))
    .sort((a, b) => (b.fit?.score ?? -1) - (a.fit?.score ?? -1) || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((j) => j.id)
}

// 오늘 새로 고를 수 있는 공고 수. 저장된 목록이 없거나 비었을 때 이 수가 늘면 다시 고른다
export function pickPoolSize(jobs: readonly PickJob[]): number {
  return jobs.filter((j) => j.mergedInto === null && j.triage === 'new' && isOpen(j)).length
}

// 저장된 목록이 있으면 그대로(지금 없는 공고만 뺀다). 분류한 공고도 남는다. 없으면 새로 고른다
export function resolvePicks(jobs: readonly PickJob[], stored: readonly string[] | null, limit = DAILY_PICKS): string[] {
  if (stored === null) return topUnsorted(jobs, limit)
  const byId = new Map(jobs.map((j) => [j.id, j]))
  return stored.filter((id) => byId.get(id)?.mergedInto === null)
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

export const picksKey = (date: string) => `${PICKS_PREFIX}${date}`

// 오늘 키의 목록을 읽는다. 깨졌거나 없으면 null. 지난 날의 키는 지운다
export function readPicks(store: Store, date: string): string[] | null {
  const mine = picksKey(date)
  const stale: string[] = []
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i)
    if (k && k.startsWith(PICKS_PREFIX) && k !== mine) stale.push(k)
  }
  for (const k of stale) store.removeItem(k)
  try {
    const v: unknown = JSON.parse(store.getItem(mine) ?? 'null')
    return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : null
  } catch { return null }
}

export function writePicks(store: Store, date: string, ids: readonly string[]): void {
  if (ids.length === 0) return // 공고가 아직 안 읽힌 첫 화면에서 하루를 빈 목록으로 굳히지 않는다
  try { store.setItem(picksKey(date), JSON.stringify(ids)) } catch { /* 저장이 막혀도 이번 화면에서는 고정된다 */ }
}

// 오늘 목록을 읽고, 없으면 새로 골라 저장한다
export function loadTodayPicks(store: Store, date: string, jobs: readonly PickJob[], limit = DAILY_PICKS): string[] {
  const stored = readPicks(store, date)
  const ids = resolvePicks(jobs, stored, limit)
  if (stored === null) writePicks(store, date, ids)
  return ids
}

// 관심인데 지원 기록이 없는 열린 공고를 마감 순으로(상시나 마감일 없음은 뒤)
export function applyTargets<T extends Pick<Job, 'id' | 'triage' | 'sources' | 'mergedInto' | 'deadline'>>(jobs: readonly T[], apps: readonly Pick<Application, 'jobId'>[]): T[] {
  const applied = new Set(apps.map((a) => a.jobId))
  return jobs
    .filter((j) => j.mergedInto === null && j.triage === 'interested' && isOpen(j) && !applied.has(j.id))
    .sort((a, b) => (a.deadline.date ?? '9999').localeCompare(b.deadline.date ?? '9999') || a.id.localeCompare(b.id))
}

// 마감까지 남은 일수가 URGENT_DAYS 이내(지난 날은 제외)
export function isUrgent(deadline: string | null, daysLeft: (d: string) => number): boolean {
  if (!deadline) return false
  const n = daysLeft(deadline)
  return n >= 0 && n <= URGENT_DAYS
}

// 지원하러 열 출처: 열린 출처 중 첫 번째, 없으면 첫 출처
export function applySource<S extends { open: boolean }>(job: { sources: readonly S[] }): S | undefined {
  return job.sources.find((s) => s.open) ?? job.sources[0]
}

// 지원하러 열 원문 주소
export function applyUrl(job: Pick<Job, 'sources'>): string | null {
  return applySource(job)?.url ?? null
}
