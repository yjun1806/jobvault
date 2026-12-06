// 적합도 구간별 서류 통과 계산(지원 화면)
import type { Application, Job } from './types.ts'
import { FIT_HIGH, FIT_LOW } from '../../shared/fit.ts'

export const PASS_STAGES = ['assignment', 'interview', 'offer'] as const
// 이 건수 미만이면 표를 숨긴다
export const MIN_SAMPLE = 3

export const isPassed = (a: Pick<Application, 'stage' | 'result'>): boolean =>
  (PASS_STAGES as readonly string[]).includes(a.stage) || (a.result !== null && (PASS_STAGES as readonly string[]).includes(a.result.stageReached))

export type FitBand = { label: string; applied: number; passed: number }

const bandOf = (score: number) => (score >= FIT_HIGH ? 0 : score >= FIT_LOW ? 1 : 2)
const LABELS = [`${FIT_HIGH}점 이상`, `${FIT_LOW}~${FIT_HIGH - 1}점`, `${FIT_LOW}점 아래`] as const

// 지원일이 있고 공고의 적합도가 있는 지원만 센다. 그런 지원이 MIN_SAMPLE건 미만이면 null
export function passRateByFit(apps: readonly Pick<Application, 'jobId' | 'appliedAt' | 'stage' | 'result'>[], jobs: Readonly<Record<string, Pick<Job, 'fit'>>>): FitBand[] | null {
  const bands = LABELS.map((label) => ({ label, applied: 0, passed: 0 }))
  let total = 0
  for (const a of apps) {
    const score = a.jobId && a.appliedAt ? jobs[a.jobId]?.fit?.score : undefined
    if (score === undefined) continue
    const b = bands[bandOf(score)]!
    b.applied += 1
    if (isPassed(a)) b.passed += 1
    total += 1
  }
  return total < MIN_SAMPLE ? null : bands
}
