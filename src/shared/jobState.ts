// 공고 한 건의 상태를 읽는 판정. 화면과 서버가 같은 규칙을 쓰도록 여기 한 곳에 둔다.
// 규격(zod)을 가져오지 않고 필요한 칸만 구조로 받아, 화면 번들에 zod가 들어가지 않게 한다

type Viewable = { triage: string; viewedAt: string | null }
type Changeable = { viewedAt: string | null; change: { at: string } | null }
type Sourced = { sources: readonly { open: boolean }[] }

// 들어온 뒤 아직 열어 보지 않은, 분류 전 공고
export const isNew = (j: Viewable): boolean => j.triage === 'new' && j.viewedAt === null

// 최신화로 바뀐 뒤 아직 열어 보지 않은 공고
export const isUp = (j: Changeable): boolean =>
  j.change !== null && (j.viewedAt === null || Date.parse(j.change.at) > Date.parse(j.viewedAt))

// 열린 출처가 하나라도 있는 공고. 출처가 없으면 열린 것으로 보지 않는다
export const isOpen = (j: Sourced): boolean => j.sources.some((s) => s.open)
