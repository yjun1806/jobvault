import { describe, expect, it } from 'vitest'
import { FIT_HIGH, FIT_LOW, fitLevel, isLowScore } from '../src/shared/fit.ts'
import { isNew, isOpen, isUp } from '../src/shared/jobState.ts'
import { appForJob, appsByJob, nowIso } from '../src/web/lib/apply.ts'
import { LOW_FIT_BELOW, isLowFit, staleJobs } from '../src/web/lib/triage.ts'
import { changedFields } from '../src/web/lib/settings.ts'
import { diffLines, pendingHeal } from '../src/web/lib/heal.ts'

describe('적합도 기준', () => {
  it('배지 구간과 낮은 적합도 묶음이 같은 경계(80, 55)를 쓴다', () => {
    expect([FIT_HIGH, FIT_LOW, LOW_FIT_BELOW]).toEqual([80, 55, 55])
    expect([fitLevel(80), fitLevel(79), fitLevel(55), fitLevel(54)]).toEqual(['high', 'mid', 'mid', 'low'])
    expect(isLowScore(54)).toBe(true)
    expect(isLowScore(55)).toBe(false)
    expect(isLowFit({ fit: { score: 54, reasons: ['r'], gaps: [], scoredAt: '' } })).toBe(true)
    expect(isLowFit({ fit: null })).toBe(false)
  })
})

describe('공고 상태 판정', () => {
  const base = { triage: 'new', viewedAt: null as string | null, change: null as { at: string } | null }
  it('NEW는 분류 전이고 아직 안 열어 본 공고', () => {
    expect(isNew(base)).toBe(true)
    expect(isNew({ ...base, viewedAt: '2026-12-06T09:00:00+09:00' })).toBe(false)
    expect(isNew({ ...base, triage: 'later' })).toBe(false)
  })

  it('UP은 열어 본 뒤에 바뀐 공고이고, 시각은 오프셋이 달라도 같은 순간으로 견준다', () => {
    expect(isUp(base)).toBe(false)
    expect(isUp({ ...base, change: { at: '2026-12-06T09:00:00+09:00' } })).toBe(true)
    // 같은 순간(00:00Z)이면 바뀐 것이 아니다. 문자열로 견주면 +09:00 쪽이 앞서 UP이 된다
    expect(isUp({ viewedAt: '2026-12-06T00:00:00Z', change: { at: '2026-12-06T09:00:00+09:00' } })).toBe(false)
    expect(isUp({ viewedAt: '2026-12-06T08:59:00+09:00', change: { at: '2026-12-06T09:00:00+09:00' } })).toBe(true)
  })

  it('열림은 열린 출처가 하나라도 있을 때만, 출처가 없으면 열리지 않은 것', () => {
    expect(isOpen({ sources: [{ open: false }, { open: true }] })).toBe(true)
    expect(isOpen({ sources: [{ open: false }] })).toBe(false)
    expect(isOpen({ sources: [] })).toBe(false)
  })

  it('방치 공고는 NEW와 같은 판정에 14일 넘음을 더한다', () => {
    const old = { triage: 'new' as const, viewedAt: null, createdAt: '2026-11-01T00:00:00+09:00' }
    expect(staleJobs([old, { ...old, viewedAt: '2026-11-02T00:00:00+09:00' }, { ...old, triage: 'later' as const }], Date.parse('2026-12-06T00:00:00+09:00'))).toEqual([old])
  })
})

describe('지원 기록 고르기', () => {
  const app = (id: string, jobId: string | null, updatedAt: string, done = false) => ({ id, jobId, updatedAt, result: done ? ({ outcome: 'rejected' } as never) : null })
  const apps = [
    app('A-1', 'J-1', '2026-12-01T00:00:00+09:00'),
    app('A-2', 'J-1', '2026-12-05T00:00:00+09:00', true),
    app('A-3', 'J-1', '2026-12-03T00:00:00+09:00'),
    app('A-4', 'J-2', '2026-12-02T00:00:00+09:00', true),
    app('A-5', 'J-2', '2026-12-01T00:00:00+09:00', true),
    app('A-6', null, '2026-12-06T00:00:00+09:00'),
  ]

  it('결과가 없는 기록이 먼저, 그다음 최근 것', () => {
    expect(appForJob(apps, 'J-1')?.id).toBe('A-3')
    expect(appForJob(apps, 'J-2')?.id).toBe('A-4')
    expect(appForJob(apps, 'J-9')).toBeUndefined()
  })

  it('목록 줄과 지원 버튼이 같은 기록을 고른다', () => {
    const map = appsByJob(apps)
    for (const id of ['J-1', 'J-2']) expect(map.get(id)?.id).toBe(appForJob(apps, id)?.id)
    expect(map.size).toBe(2)
  })

  it('시각은 오프셋이 달라도 같은 순간으로 견준다', () => {
    const same = [app('A-1', 'J-1', '2026-12-06T09:00:00+09:00'), app('A-2', 'J-1', '2026-12-06T00:30:00Z')]
    expect(appForJob(same, 'J-1')?.id).toBe('A-2')
  })
})

describe('nowIso', () => {
  it('서버처럼 지역 오프셋을 붙이고, 같은 순간을 가리킨다', () => {
    const d = new Date('2026-12-06T00:30:15Z')
    const out = nowIso(d)
    expect(out).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/)
    expect(Date.parse(out)).toBe(Date.parse('2026-12-06T00:30:15Z'))
  })
})

describe('changedFields', () => {
  it('값이 달라진 첫 단계 칸만 모으고, 안쪽 값은 내용으로 견준다', () => {
    const before = { a: 1, b: { x: [1, 2] }, c: 'k' }
    expect(changedFields(before, { a: 1, b: { x: [1, 2] }, c: 'k' })).toEqual({})
    expect(changedFields(before, { a: 2, b: { x: [1, 2] }, c: 'k' })).toEqual({ a: 2 })
    expect(changedFields(before, { a: 1, b: { x: [1, 3] }, c: 'z' })).toEqual({ b: { x: [1, 3] }, c: 'z' })
  })
})

describe('고친 판 승인 계산', () => {
  const o = (approved: boolean) => ({ skill: 's', sha: 'x', approved, approvedAt: null, changedSinceApproval: false, files: [], diff: '' })

  it('승인 대기 수는 승인되지 않은 고친 판만 센다', () => {
    expect(pendingHeal([])).toBe(0)
    expect(pendingHeal([o(true), o(false), o(false)])).toBe(2)
  })

  it('diff 줄을 머리말, 구역, 추가, 삭제, 그대로로 가른다', () => {
    const diff = ['diff --git a/x b/x', 'index 1..2 100644', '--- a/x', '+++ b/x', '@@ -1,2 +1,2 @@', ' same', '-old', '+new', ''].join('\n')
    expect(diffLines(diff).map((l) => l.kind)).toEqual(['meta', 'meta', 'meta', 'meta', 'hunk', 'ctx', 'del', 'add'])
    expect(diffLines('')).toEqual([])
  })

  it('--- 와 +++ 머리는 삭제와 추가로 세지 않는다', () => {
    expect(diffLines('--- a/x\n+++ b/x').every((l) => l.kind === 'meta')).toBe(true)
  })
})
