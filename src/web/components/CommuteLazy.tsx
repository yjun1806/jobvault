// 출퇴근 구역. 공고 서랍과 회사 서랍에서 똑같이 보인다. 지도 라이브러리는 이때만 받는다.
// 공고 업데이트는 시간만 잰다. 실제 선로와 걷는 길은 이 구역의 「경로 그리기」를 누를 때만 그린다
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Path, ArrowClockwise } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { api } from '../lib/api.ts'
import { reloadOnceForNewBuild } from '../lib/reload.ts'

const CommuteRoute = lazy(() => import('./CommuteRoute.tsx').catch((e: unknown) => { reloadOnceForNewBuild(); throw e }))

// 지금 이 회사를 재고 있나. 서버에 4초마다 묻되, 회사 파일의 출퇴근 값이 재기를 시작할 때와 달라지면(서버가 결과를 쓴 것) 묻지 않고 바로 끝낸다.
// 끝난 직후 몇 초는 서버가 아직 정리 중이라 「재는 중」으로 답할 수 있어 그 답을 무시한다
const IGNORE_AFTER_END_MS = 8000
function useMeasuring(id: string, sig: string) {
  const [on, setOn] = useState(false)
  const base = useRef<string | null>(null) // 재기를 시작할 때의 출퇴근 값
  const endedAt = useRef(0)
  useEffect(() => {
    let alive = true
    const check = () => void api.commuteMeasuring().then((ids) => {
      if (!alive || Date.now() - endedAt.current < IGNORE_AFTER_END_MS) return
      if (!ids.includes(id)) base.current = null
      setOn(ids.includes(id))
    }).catch(() => {})
    check()
    const t = setInterval(check, 4000)
    return () => { alive = false; clearInterval(t) }
  }, [id])
  useEffect(() => {
    if (base.current !== null && sig !== base.current) { base.current = null; endedAt.current = Date.now(); setOn(false) }
  }, [sig])
  const begin = () => { base.current = sig; endedAt.current = 0; setOn(true) }
  const cancel = () => { base.current = null; setOn(false) }
  return [on, begin, cancel] as const
}

export function Commute({ company, state }: { company: Company; state: VaultState }) {
  const [measuring, beginMeasuring, cancelMeasuring] = useMeasuring(company.id, JSON.stringify(company.commute))
  const [error, setError] = useState<string | null>(null)
  const c = company.commute
  const drawn = Boolean(c?.legs.some((l) => l.path.length > 1))
  const start = () => { setError(null); beginMeasuring(); void api.measureCommute(company.id).catch((e: unknown) => { cancelMeasuring(); setError(String((e as Error).message ?? e)) }) }
  const action = measuring
    ? <span className="app-saved"><span className="ui-spinner" aria-hidden />경로를 그리는 중(보통 몇 초)</span>
    : <button type="button" className={`ui-btn ui-btn--sm ${drawn ? 'ui-btn--ghost' : 'ui-btn--secondary'}`} onClick={start} disabled={!company.address.text}>
        {drawn ? <ArrowClockwise size={14} aria-hidden /> : <Path size={14} aria-hidden />}{drawn ? '경로 다시 재기' : c ? '경로 그리기' : '지금 재기'}
      </button>
  if (!c) {
    return (
      <div className="app-commute__empty">
        <p className="app-muted">{company.address.text ? '아직 재지 않았습니다. 다음 「공고 업데이트」 때 시간을 잽니다.' : '주소를 아직 모릅니다. 회사 조사로 주소를 채우면 잴 수 있습니다.'}</p>
        {company.address.text ? action : null}
        {error ? <p className="app-commute__error">{error}</p> : null}
      </div>
    )
  }
  const home = state.singles.preferences?.commute.fromCoords ?? null
  return (
    <Suspense fallback={<div className="ui-skeleton" style={{ height: 380 }} aria-busy="true" />}>
      <CommuteRoute commute={c} home={home} to={company.address.coords} toLabel={company.address.text} action={action} />
      {error ? <p className="app-commute__error">{error}</p> : null}
    </Suspense>
  )
}
