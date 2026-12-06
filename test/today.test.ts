import { describe, expect, it } from 'vitest'
import { applySource, applyTargets, applyUrl, isUrgent, loadTodayPicks, pickPoolSize, readPicks, resolvePicks, topUnsorted } from '../src/web/lib/today.ts'
import { isPassed, passRateByFit } from '../src/web/lib/passRate.ts'
import { appliedPatch } from '../src/web/lib/apply.ts'

const src = (open: boolean, url = 'https://x.test/a') => ({ skill: 'source-x', site: 'X', url, postingId: null, foundAt: '', lastSeenAt: '', open, checkedAt: null, fingerprint: null, failures: 0 })
const job = (id: string, score: number | null, over: Record<string, unknown> = {}) => ({
  id, triage: 'new' as const, mergedInto: null, sources: [src(true)],
  fit: score === null ? null : { score, reasons: ['r'], gaps: [], scoredAt: '' },
  deadline: { date: null as string | null, rolling: false }, ...over,
})

class Mem {
  data = new Map<string, string>()
  get length() { return this.data.size }
  key(i: number) { return [...this.data.keys()][i] ?? null }
  getItem(k: string) { return this.data.get(k) ?? null }
  setItem(k: string, v: string) { this.data.set(k, v) }
  removeItem(k: string) { this.data.delete(k) }
}

describe('topUnsorted', () => {
  it('분류 전이고 열린 공고만, 적합도 높은 순으로 limit건', () => {
    const jobs = [job('J-1', 50), job('J-2', 90), job('J-3', 70, { triage: 'skipped' }), job('J-4', 95, { sources: [src(false)] }), job('J-5', null), job('J-6', 80, { mergedInto: 'J-2' }), job('J-7', 60)]
    expect(topUnsorted(jobs, 3)).toEqual(['J-2', 'J-7', 'J-1'])
    expect(topUnsorted(jobs, 10)).toEqual(['J-2', 'J-7', 'J-1', 'J-5'])
  })
})

describe('하루 고정', () => {
  it('처음에는 고르고 저장하며, 이후 새 공고가 들어와도 같은 목록이다', () => {
    const store = new Mem()
    const first = loadTodayPicks(store, '2026-12-06', [job('J-1', 50), job('J-2', 90)], 2)
    expect(first).toEqual(['J-2', 'J-1'])
    const later = loadTodayPicks(store, '2026-12-06', [job('J-1', 50), job('J-2', 90), job('J-3', 99)], 2)
    expect(later).toEqual(['J-2', 'J-1'])
  })

  it('분류한 공고도 목록에 남고, 없어졌거나 합쳐진 공고는 빠진다', () => {
    const jobs = [job('J-1', 50, { triage: 'interested' }), job('J-2', 90, { mergedInto: 'J-1' })]
    expect(resolvePicks(jobs, ['J-1', 'J-2', 'J-9'])).toEqual(['J-1'])
  })

  it('날이 바뀌면 새로 고르고 지난 날의 키를 지운다', () => {
    const store = new Mem()
    loadTodayPicks(store, '2026-12-06', [job('J-1', 50)], 5)
    const next = loadTodayPicks(store, '2026-12-07', [job('J-1', 50, { triage: 'skipped' }), job('J-2', 40)], 5)
    expect(next).toEqual(['J-2'])
    expect([...store.data.keys()]).toEqual(['jobvault.todayPicks.2026-12-07'])
  })

  it('공고가 아직 없을 때는 빈 목록을 저장하지 않는다', () => {
    const store = new Mem()
    expect(loadTodayPicks(store, '2026-12-06', [])).toEqual([])
    expect(readPicks(store, '2026-12-06')).toBeNull()
  })

  it('고를 공고가 없어 비어 있던 날은 분류 전 공고가 생기면 다시 고르고, 그 뒤로는 고정한다', () => {
    const store = new Mem()
    const none = [job('J-1', 50, { triage: 'skipped' })]
    expect(pickPoolSize(none)).toBe(0)
    expect(loadTodayPicks(store, '2026-12-06', none)).toEqual([])
    const some = [...none, job('J-2', 70)]
    expect(pickPoolSize(some)).toBe(1)
    expect(loadTodayPicks(store, '2026-12-06', some)).toEqual(['J-2'])
    expect(loadTodayPicks(store, '2026-12-06', [...some, job('J-3', 99)])).toEqual(['J-2'])
  })

  it('고를 수 있는 공고 수는 분류 전이고 열린 공고만 센다', () => {
    const jobs = [job('J-1', 1), job('J-2', 1, { triage: 'later' }), job('J-3', 1, { sources: [src(false)] }), job('J-4', 1, { mergedInto: 'J-1' }), job('J-5', 1, { sources: [] })]
    expect(pickPoolSize(jobs)).toBe(1)
  })

  it('저장된 값이 깨졌으면 새로 고른다', () => {
    const store = new Mem()
    store.setItem('jobvault.todayPicks.2026-12-06', '{oops')
    expect(loadTodayPicks(store, '2026-12-06', [job('J-1', 10)])).toEqual(['J-1'])
  })
})

describe('지원할 공고', () => {
  const dl = (date: string | null, rolling = false) => ({ date, rolling })
  it('관심이고 지원 기록이 없는 열린 공고를 마감 순으로, 마감 없음은 뒤에 둔다', () => {
    const jobs = [
      job('J-1', 1, { triage: 'interested', deadline: dl('2026-12-20') }),
      job('J-2', 1, { triage: 'interested', deadline: dl(null, true) }),
      job('J-3', 1, { triage: 'interested', deadline: dl('2026-12-10') }),
      job('J-4', 1, { triage: 'interested', deadline: dl('2026-12-09') }),
      job('J-5', 1, { triage: 'later', deadline: dl('2026-12-08') }),
      job('J-6', 1, { triage: 'interested', sources: [src(false)], deadline: dl('2026-12-08') }),
    ]
    expect(applyTargets(jobs, [{ jobId: 'J-4' }]).map((j) => j.id)).toEqual(['J-3', 'J-1', 'J-2'])
  })

  it('마감이 3일 안(오늘 포함, 지난 날 제외)이면 급하다', () => {
    const left = (d: string) => Math.round((Date.parse(d) - Date.parse('2026-12-06')) / 86_400_000)
    expect(isUrgent('2026-12-09', left)).toBe(true)
    expect(isUrgent('2026-12-06', left)).toBe(true)
    expect(isUrgent('2026-12-10', left)).toBe(false)
    expect(isUrgent('2026-12-05', left)).toBe(false)
    expect(isUrgent(null, left)).toBe(false)
  })

  it('원문 주소는 열린 출처의 첫 번째, 열린 것이 없으면 첫 출처', () => {
    expect(applyUrl({ sources: [src(false, 'https://a'), src(true, 'https://b'), src(true, 'https://c')] })).toBe('https://b')
    expect(applyUrl({ sources: [src(false, 'https://a')] })).toBe('https://a')
  })

  it('지원 기록의 채널은 실제로 연 출처에서 만든다', () => {
    const a = { ...src(false, 'https://a'), site: 'A' }
    const b = { ...src(true, 'https://b'), site: 'B' }
    expect(applySource({ sources: [a, b] })).toBe(b)
    expect(applySource({ sources: [] })).toBeUndefined()
  })

  it('「지원했어요」는 지원함 단계와 오늘 날짜, 기록 한 줄을 만든다', () => {
    const before = { events: [] as { at: string; title: string; note: string; tone: 'neutral' }[] }
    const p = appliedPatch(before, '2026-12-06', '2026-12-06T01:00:00Z')
    expect(p).toMatchObject({ stage: 'applied', appliedAt: '2026-12-06', events: [{ title: '지원했다', at: '2026-12-06T01:00:00Z' }] })
    expect(before.events).toEqual([])
  })
})

describe('적합도별 서류 통과', () => {
  const app = (jobId: string | null, appliedAt: string | null, stage: string, reached?: string) => ({
    jobId, appliedAt, stage: stage as never,
    result: reached ? ({ outcome: 'rejected', at: '2026-12-01', stageReached: reached, reason: '', offer: null } as never) : null,
  })
  const jobs = { 'J-1': { fit: { score: 80 } }, 'J-2': { fit: { score: 79 } }, 'J-3': { fit: { score: 55 } }, 'J-4': { fit: { score: 54 } }, 'J-5': { fit: null } } as never

  it('구간 경계는 80, 55이고 결과의 도달 단계도 통과로 센다', () => {
    const apps = [
      app('J-1', '2026-11-01', 'interview'),
      app('J-2', '2026-11-01', 'closed', 'assignment'),
      app('J-3', '2026-11-01', 'screening'),
      app('J-4', '2026-11-01', 'closed', 'screening'),
    ]
    expect(passRateByFit(apps, jobs)).toEqual([
      { label: '80점 이상', applied: 1, passed: 1 },
      { label: '55~79점', applied: 2, passed: 1 },
      { label: '55점 아래', applied: 1, passed: 0 },
    ])
  })

  it('지원일이 없거나 공고나 적합도가 없는 지원은 세지 않고, 3건 미만이면 null', () => {
    const apps = [app('J-1', '2026-11-01', 'applied'), app('J-2', null, 'preparing'), app(null, '2026-11-01', 'applied'), app('J-5', '2026-11-01', 'applied'), app('J-9', '2026-11-01', 'applied')]
    expect(passRateByFit(apps, jobs)).toBeNull()
    expect(passRateByFit([...apps, app('J-3', '2026-11-02', 'applied'), app('J-4', '2026-11-02', 'applied')], jobs)?.map((b) => b.applied)).toEqual([1, 1, 1])
  })

  it('isPassed: 서류 심사 단계는 통과가 아니다', () => {
    expect(isPassed(app('J-1', 'x', 'screening'))).toBe(false)
    expect(isPassed(app('J-1', 'x', 'offer'))).toBe(true)
  })
})
