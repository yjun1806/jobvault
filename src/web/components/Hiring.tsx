// 전형: 단계를 차례대로 잇고, 과제나 코딩 테스트처럼 준비가 필요한 단계를 따로 표시한다
import type { Job } from '../lib/types.ts'

// 준비가 드는 단계. 단계와 전형을 말한 줄을 함께 본다
const KINDS: [string, RegExp][] = [
  ['코딩 테스트', /코딩\s*테스트|코테|알고리즘|온라인\s*(코딩|테스트)|프로그래머스|codility|hackerrank|coding\s*test/i],
  ['과제', /과제|사전\s*과제|take[-\s]?home|assignment/i],
  ['라이브 코딩', /라이브\s*코딩|페어\s*프로그래밍|화이트보드|live\s*coding/i],
  ['인적성', /인적성|적성\s*검사|인성\s*검사|역량\s*검사|AI\s*면접/i],
]

export function hiringKinds(h: Job['hiring']): string[] {
  if (!h) return []
  const text = [...h.steps, ...h.notes].join('\n')
  return KINDS.filter(([, re]) => re.test(text)).map(([k]) => k)
}

// 목록 제목 옆 작은 표시
export function HiringTags({ job }: { job: Job }) {
  const kinds = hiringKinds(job.hiring).filter((k) => k !== '인적성')
  return <>{kinds.map((k) => <span key={k} className="app-flag app-flag--hiring">{k}</span>)}</>
}

// 서랍의 전형 구역
export function HiringSteps({ hiring }: { hiring: Job['hiring'] }) {
  if (hiring === null) return <p className="app-muted">아직 읽지 않았습니다. 다음 「공고 업데이트」 때 채웁니다.</p>
  if (hiring.steps.length + hiring.notes.length === 0) return <p className="app-muted">공고에 전형이 적혀 있지 않습니다.</p>
  const kinds = hiringKinds(hiring)
  const marked = (s: string) => KINDS.some(([k, re]) => k !== '인적성' && re.test(s))
  return (
    <>
      {hiring.steps.length > 0 ? (
        <ol className="app-hiring">
          {hiring.steps.map((s, i) => <li key={`${i}:${s}`} data-mark={marked(s) || undefined}>{s}</li>)}
        </ol>
      ) : null}
      <p className="app-hiring__sum">
        {kinds.length > 0 ? `준비할 것: ${kinds.join(', ')}` : hiring.steps.length > 0 ? '과제와 코딩 테스트는 적혀 있지 않습니다.' : null}
      </p>
      {hiring.notes.length > 0 ? <ul className="app-dlist">{hiring.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
    </>
  )
}
