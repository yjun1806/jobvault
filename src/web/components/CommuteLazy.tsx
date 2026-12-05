// 출퇴근 경로를 서랍에서 쓸 때. 지도 라이브러리는 이때만 받는다
import { lazy, Suspense } from 'react'
import type { Company, VaultState } from '../lib/types.ts'
import { reloadOnceForNewBuild } from '../lib/reload.ts'

const CommuteRoute = lazy(() => import('./CommuteRoute.tsx').catch((e: unknown) => { reloadOnceForNewBuild(); throw e }))

export function Commute({ company, state, compact }: { company: Company; state: VaultState; compact?: boolean }) {
  const c = company.commute
  if (!c) return <p className="app-muted">아직 재지 않았습니다. 다음 「공고 업데이트」 때 잽니다.</p>
  const home = state.singles.preferences?.commute.fromCoords ?? null
  return (
    <Suspense fallback={<div className="ui-skeleton" style={{ height: compact ? 260 : 380 }} aria-busy="true" />}>
      <CommuteRoute commute={c} home={home} to={company.address.coords} toLabel={company.address.text} compact={compact} />
    </Suspense>
  )
}
