// 회사까지 마지막으로 내리는 역과 걷는 시간(출퇴근 경로에서). 「판교역 도보 4분」
import type { Company } from './types.ts'

export function stationAccess(c: Company | undefined): string | null {
  const legs = c?.commute?.legs ?? []
  const lastRide = [...legs].reverse().find((l) => l.mode !== 'walk')
  if (!lastRide?.alight) return null
  const after = legs.slice(legs.indexOf(lastRide) + 1).filter((l) => l.mode === 'walk').reduce((n, l) => n + l.minutes, 0)
  const name = lastRide.mode === 'bus' ? `${lastRide.alight.name} 정류장` : lastRide.alight.name
  return after > 0 ? `${name} 도보 ${after}분` : name
}

// 공고 목록의 위치 한 줄: 「서울 영등포구(여의도역 도보 3분)」
export function placeLine(text: string, c: Company | undefined): string {
  const near = stationAccess(c)
  if (!text) return near ?? ''
  return near ? `${text}(${near})` : text
}
