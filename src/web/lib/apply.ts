// 지원 기록에 쓰는 값과 고르는 규칙. 「지원했어요」가 쓰는 값의 단계와 이력서 자동 붙이기는 서버가 따라 처리한다
import type { Application } from './types.ts'

// 이 컴퓨터 시간대의 오프셋을 붙인 ISO 시각(서버의 nowIso와 같은 꼴, 예: 2026-12-06T09:12:00+09:00)
export function nowIso(now: Date = new Date()): string {
  const off = -now.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
  const local = new Date(now.getTime() + off * 60_000).toISOString().slice(0, 19)
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`
}

export function appliedPatch(app: Pick<Application, 'events'>, today: string, at: string = nowIso()) {
  return {
    stage: 'applied' as const,
    appliedAt: today,
    events: [...app.events, { at, title: '지원했다', note: '', tone: 'info' as const }],
  }
}

type Pickable = Pick<Application, 'jobId' | 'result' | 'updatedAt'>

// 한 공고에 지원 기록이 여럿일 때 대표를 고르는 규칙: 결과가 없는(진행 중) 기록이 먼저, 그다음 최근에 고친 것
const better = (a: Pickable, b: Pickable): boolean => {
  if ((a.result === null) !== (b.result === null)) return a.result === null
  return (Date.parse(a.updatedAt) || 0) > (Date.parse(b.updatedAt) || 0)
}

export function appForJob<T extends Pickable>(apps: Iterable<T>, jobId: string): T | undefined {
  let best: T | undefined
  for (const a of apps) if (a.jobId === jobId && (!best || better(a, best))) best = a
  return best
}

// 공고마다 대표 지원 기록. appForJob과 같은 규칙이다
export function appsByJob<T extends Pickable>(apps: Iterable<T>): Map<string, T> {
  const m = new Map<string, T>()
  for (const a of apps) {
    if (!a.jobId) continue
    const prev = m.get(a.jobId)
    if (!prev || better(a, prev)) m.set(a.jobId, a)
  }
  return m
}
