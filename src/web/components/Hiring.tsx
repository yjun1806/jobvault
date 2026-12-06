// 전형: 단계를 차례대로 잇고, 과제나 코딩 테스트처럼 준비가 필요한 단계를 따로 표시한다
import type { Job } from '../lib/types.ts'

// 준비가 드는 단계. 단계와 전형을 말한 줄을 함께 본다
const KINDS: [string, RegExp][] = [
  ['코딩 테스트', /코딩\s*테스트|코테|알고리즘|(온라인|오프라인)\s*(코딩|테스트)|실기\s*시험|프로그래머스|codility|hackerrank|coding\s*test/i],
  ['직무 테스트', /직무\s*테스트/],
  ['과제', /과제|사전\s*과제|take[-\s]?home|assignment/i],
  ['라이브 코딩', /라이브\s*코딩|페어\s*프로그래밍|화이트보드|live\s*coding/i],
  ['인적성', /인적성|적성\s*검사|인성\s*검사|역량\s*검사|AI\s*면접/i],
]

// sure: 단계에 있는 것. maybe: 「상황에 따라 과제가 추가될 수 있다」처럼 다른 줄에만 있는 것
export function hiringKinds(h: Job['hiring']): { sure: string[]; maybe: string[] } {
  if (!h) return { sure: [], maybe: [] }
  const steps = h.steps.join('\n')
  const notes = h.notes.join('\n')
  const sure = KINDS.filter(([, re]) => re.test(steps)).map(([k]) => k)
  const maybe = KINDS.filter(([k, re]) => !sure.includes(k) && re.test(notes)).map(([k]) => k)
  return { sure, maybe }
}

// 목록 제목 옆 작은 표시
export function HiringTags({ job }: { job: Job }) {
  const kinds = hiringKinds(job.hiring).sure.filter((k) => k !== '인적성')
  return <>{kinds.map((k) => <span key={k} className="app-flag app-flag--hiring">{k}</span>)}</>
}

// 서랍의 전형 구역
export function HiringSteps({ hiring }: { hiring: Job['hiring'] }) {
  if (hiring === null) return <p className="app-muted">아직 읽지 않았습니다. 다음 「공고 업데이트」 때 채웁니다.</p>
  if (hiring.steps.length + hiring.notes.length === 0) return <p className="app-muted">공고에 전형이 적혀 있지 않습니다.</p>
  const { sure, maybe } = hiringKinds(hiring)
  const marked = (s: string) => KINDS.some(([k, re]) => k !== '인적성' && re.test(s))
  return (
    <>
      {hiring.steps.length > 0 ? (
        <ol className="app-hiring">
          {hiring.steps.map((s, i) => <li key={`${i}:${s}`} data-mark={marked(s) || undefined}>{s}</li>)}
        </ol>
      ) : null}
      <p className="app-hiring__sum">
        {[
          sure.length > 0 ? `준비할 것: ${sure.join(', ')}` : hiring.steps.length > 0 && maybe.length === 0 ? '과제와 코딩 테스트는 적혀 있지 않습니다.' : '',
          maybe.length > 0 ? `상황에 따라: ${maybe.join(', ')}` : '',
        ].filter(Boolean).join('. ')}
      </p>
      {hiring.notes.length > 0 ? <ul className="app-dlist">{hiring.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
    </>
  )
}
