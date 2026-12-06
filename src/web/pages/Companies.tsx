// 회사: 공고 목록과 같은 꼴의 표. 줄을 누르면 오른쪽 서랍에 상세가 열린다
import { CompanyIcon } from '../components/CompanyIcon.tsx'
import { useMemo, useState } from 'react'
import { Buildings, MagnifyingGlass } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { relativeIso } from '../lib/format.ts'
import { isOpen } from '../../shared/jobState.ts'
import { CompanyDrawer } from './companies/CompanyDrawer.tsx'
import { VerdictBadge } from './companies/VerdictBadge.tsx'

type Sort = 'jobs' | 'name' | 'commute'

export function Companies({ state, selectedId }: { state: VaultState; selectedId: string | null }) {
  const [sort, setSort] = useState<Sort>('jobs')
  const [q, setQ] = useState('')
  const jobsOf = useMemo(() => {
    const m = new Map<string, number>()
    for (const j of Object.values(state.jobs)) if (j.mergedInto === null && isOpen(j)) m.set(j.companyId, (m.get(j.companyId) ?? 0) + 1)
    return m
  }, [state.jobs])
  const all = Object.values(state.companies)
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = all.filter((c) => !needle || [c.name, ...c.aliases, ...c.industry].join(' ').toLowerCase().includes(needle))
    const commute = (c: Company) => c.commute?.minutes ?? 9999
    return [...list].sort((a, b) =>
      sort === 'jobs' ? (jobsOf.get(b.id) ?? 0) - (jobsOf.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'ko')
        : sort === 'commute' ? commute(a) - commute(b)
          : a.name.localeCompare(b.name, 'ko'))
  }, [all, q, sort, jobsOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const selected = selectedId ? state.companies[selectedId] : undefined

  if (all.length === 0) return <Empty icon={Buildings} title="아직 회사가 없습니다" text="공고를 찾으면 회사도 함께 생깁니다." />
  return (
    <>
      <div className="app-head"><div className="app-head__text"><h2 className="ui-heading ui-heading--1">회사 {all.length}곳</h2></div></div>
      <div className="app-split__list">
        <div className="app-toolbar">
          <div className="ui-input-wrap app-toolbar__grow">
            <MagnifyingGlass size={16} className="ui-icon" aria-hidden />
            <input className="ui-input ui-input--sm" type="search" placeholder="회사 이름, 분야로 찾기" aria-label="회사 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="ui-segmented ui-segmented--sm" role="radiogroup" aria-label="정렬">
            {(['jobs', 'name', 'commute'] as Sort[]).map((s) => (
              <label className="ui-segmented__item" key={s}>
                <input className="ui-segmented__input" type="radio" name="c-sort" checked={sort === s} onChange={() => setSort(s)} />
                <span>{{ jobs: '공고 많은 순', name: '이름순', commute: '출퇴근순' }[s]}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="app-tablebox">
          <table className="ui-table">
            <thead><tr><th scope="col">회사</th><th scope="col">열린 공고</th><th scope="col" className="app-wide-only">출퇴근</th><th scope="col">평판</th><th scope="col" className="app-wide-only">성장성</th><th scope="col" className="app-wide-only">조사</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="app-row" aria-selected={c.id === selectedId} onClick={() => { window.location.hash = href('companies', c.id) }}>
                  <td>
                    <a className="app-link" href={href('companies', c.id)}>
                      <span className="ui-table__primary app-coname"><CompanyIcon id={c.id} name={c.name} hasHomepage={c.homepage !== null} />{c.name}</span>
                      <span className="ui-table__sub">{c.industry.join(', ') || '분야 모름'}</span>
                    </a>
                  </td>
                  <td>{jobsOf.get(c.id) ?? 0}건</td>
                  <td className="app-wide-only">{c.commute ? `${c.commute.minutes}분` : '—'}</td>
                  <td><VerdictBadge kind="reputation" v={c.verdicts.reputation.value} /></td>
                  <td className="app-wide-only"><VerdictBadge kind="growth" v={c.verdicts.growth.value} /></td>
                  <td className="app-wide-only app-muted">{c.researchedAt ? relativeIso(c.researchedAt) : '조사 전'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 ? <Empty compact icon={MagnifyingGlass} title="찾는 회사가 없습니다" text="검색어를 지워 보세요." /> : null}
        </div>
      </div>
      {selected ? <CompanyDrawer c={selected} state={state} onClose={() => { window.location.hash = href('companies') }} /> : null}
    </>
  )
}
