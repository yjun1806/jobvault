// 매일 자동 실행: 지금 새 공고 찾기를 시작할지 정하는 순수 함수. 서버의 예약기(src/server/scheduler.ts)가 1분마다 부른다
export type ScheduleSettings = { enabled: boolean; time: string }
export type RunStamp = { task: string; startedAt: string }

// 내 컴퓨터 시간대의 날짜(YYYY-MM-DD)
export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function minutesOf(time: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? h * 60 + min : null
}

export type ScheduleInput = {
  schedule: ScheduleSettings
  now: Date
  runs: RunStamp[] // 지금까지의 실행 기록
  busy: boolean // 이미 실행 중인 작업이 있다
  agentReady: boolean
  attemptedDate: string | null // 오늘 시작하려다 실패해 더 시도하지 않기로 한 날짜(서버가 켜져 있는 동안만 기억한다)
}

export type ScheduleVerdict = { run: true } | { run: false; why: 'off' | 'not-yet' | 'done-today' | 'attempted' | 'busy' | 'agent-not-ready' }

export function decideScheduled(i: ScheduleInput): ScheduleVerdict {
  const at = minutesOf(i.schedule.time)
  if (!i.schedule.enabled || at === null) return { run: false, why: 'off' }
  if (i.now.getHours() * 60 + i.now.getMinutes() < at) return { run: false, why: 'not-yet' }
  const day = localDate(i.now)
  if (i.runs.some((r) => r.task === 'find-jobs' && localDate(new Date(r.startedAt)) === day)) return { run: false, why: 'done-today' }
  if (i.attemptedDate === day) return { run: false, why: 'attempted' }
  if (i.busy) return { run: false, why: 'busy' }
  if (!i.agentReady) return { run: false, why: 'agent-not-ready' }
  return { run: true }
}
