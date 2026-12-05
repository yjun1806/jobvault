// 회사: 공고 목록과 같은 꼴의 표. 줄을 누르면 오른쪽 서랍에 상세가 열린다
import { useMemo, useState } from 'react'
import { Buildings, MagnifyingGlass, Question, X, ArrowsClockwise } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { Badge, Empty, Fit, Meta, Chips } from '../components/ui.tsx'
import { Drawer, DSection, PeekLink } from '../components/Drawer.tsx'
import { JobFlags } from '../components/JobFlags.tsx'
import { href } from '../lib/router.ts'
import { monthDay, relativeIso } from '../lib/format.ts'
import { verdictLabel, verdictTone } from '../lib/labels.ts'
import { useRunAgent } from '../components/Run.tsx'
import { useSkills } from './Sources.tsx'
import { Commute } from '../components/CommuteLazy.tsx'

type Sort = 'jobs' | 'name' | 'commute'

export function Companies({ state, selectedId }: { state: VaultState; selectedId: string | null }) {
  const [sort, setSort] = useState<Sort>('jobs')
  const [q, setQ] = useState('')
  const jobsOf = useMemo(() => {
    const m = new Map<string, number>()
    for (const j of Object.values(state.jobs)) if (j.mergedInto === null && j.sources.some((s) => s.open)) m.set(j.companyId, (m.get(j.companyId) ?? 0) + 1)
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
                      <span className="ui-table__primary">{c.name}</span>
                      <span className="ui-table__sub">{c.industry.join(', ') || '분야 모름'}</span>
                    </a>
                  </td>
                  <td>{jobsOf.get(c.id) ?? 0}건</td>
                  <td className="app-wide-only">{c.commute ? `${c.commute.minutes}분` : '—'}</td>
                  <td><VerdictBadge v={c.verdicts.reputation.value} /></td>
                  <td className="app-wide-only"><VerdictBadge v={c.verdicts.growth.value} /></td>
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

function VerdictBadge({ v }: { v: Company['verdicts']['growth']['value'] }) {
  return v === 'unknown' ? <span className="app-muted">—</span> : <Badge tone={verdictTone[v]}>{verdictLabel[v]}</Badge>
}

const RESEARCH_STATUS = { ok: ['success', '조사함'], 'not-found': ['neutral', '찾지 못함'], 'login-required': ['warning', '로그인 필요'], failed: ['danger', '실패'] } as const

// 회사 상세: 왼쪽은 판단과 평, 이 회사 공고. 오른쪽은 기본 정보와 조사 기록
export function CompanyDrawer({ c, state, onClose, level }: { c: Company; state: VaultState; onClose: () => void; level?: number }) {
  const run = useRunAgent()
  const skills = useSkills()
  const jobs = Object.values(state.jobs).filter((j) => j.companyId === c.id && j.mergedInto === null)
  const v = c.verdicts
  const research = Object.entries(c.research)
  const skillLabel = (name: string) => skills?.find((s) => s.name === name)?.label ?? name.replace(/^company-/, '')
  return (
    <Drawer onClose={onClose} level={level} labelledBy={`company-title-${c.id}`} focusKey={c.id}>
      <header className="app-dhead">
        <div className="app-dhead__line">
          {c.industry.map((x) => <span className="ui-tag" key={x}>{x}</span>)}
          {c.funding ? <span className="ui-tag">{c.funding}</span> : null}
          <span style={{ flex: 1 }} />
          <button type="button" className="ui-drawer__close" aria-label="상세 닫기" onClick={onClose}><X size={20} /></button>
        </div>
        <h3 className="app-dhead__title" id={`company-title-${c.id}`}>{c.name}</h3>
        {c.summary ? <p className="app-dhead__sub">{c.summary}</p> : null}
      </header>
      <div className="ui-drawer__body app-dbody">
        <div className="app-dmain">
          <div className="app-verdicts app-verdicts--3" aria-label="한눈에 보는 판단">
            <Verdict k="성장성" v={v.growth} />
            <Verdict k="평판" v={v.reputation} />
            <Verdict k="복지" v={v.benefits} />
          </div>
          <DSection title="출퇴근"><Commute company={c} state={state} /></DSection>
          {c.pros.length > 0 ? <DSection title="자주 나오는 장점"><ul className="app-dlist">{c.pros.map((x) => <li key={x}>{x}</li>)}</ul></DSection> : null}
          {c.cons.length > 0 ? <DSection title="자주 나오는 단점"><ul className="app-dlist">{c.cons.map((x) => <li key={x}>{x}</li>)}</ul></DSection> : null}
          {c.askInInterview.length > 0 ? (
            <DSection title="면접에서 확인할 것">
              <ul className="app-reasons">{c.askInInterview.map((x) => <li key={x}><Question size={16} className="ui-icon" aria-hidden />{x}</li>)}</ul>
            </DSection>
          ) : null}
          <DSection title={`이 회사 공고 ${jobs.length}건`}>
            {jobs.length === 0 ? <p className="app-muted">지금 보고 있는 공고가 없습니다.</p> : (
              <ul className="app-djobs">
                {jobs.map((j) => (
                  <li key={j.id}>
                    <PeekLink className="app-djobs__row" item={{ kind: 'job', id: j.id }} href={href('jobs', j.id)}>
                      <span className="app-djobs__title">{j.title} <JobFlags job={j} /></span>
                      <span className="app-djobs__due">{j.deadline.date ? `${monthDay(j.deadline.date)} 마감` : j.deadline.rolling ? '상시' : ''}</span>
                      <Fit score={j.fit?.score} />
                    </PeekLink>
                  </li>
                ))}
              </ul>
            )}
          </DSection>
        </div>
        <aside className="app-drail" aria-label="기본 정보와 조사 기록">
          {jobs.length > 0 ? (
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => run({ task: 'update-jobs', ids: jobs.map((j) => j.id) })}><ArrowsClockwise size={16} aria-hidden />이 회사 공고 업데이트</button>
          ) : null}
          <DSection title="기본 정보">
            <Meta items={[
              ['설립', c.founded ? `${c.founded}년` : null],
              ['직원', c.size.employees !== null ? `${c.size.employees}명` : null],
              ['주소', c.address.text],
              ['다른 이름', c.aliases.length ? <Chips items={c.aliases} /> : null],
              ['홈페이지', c.homepage ? <a href={c.homepage} target="_blank" rel="noreferrer noopener">{new URL(c.homepage).host}</a> : null],
            ]} />
          </DSection>
          <DSection title="조사 기록">
            {research.length === 0 ? <p className="app-muted">아직 조사하지 않았습니다.</p> : (
              <ul className="app-dresearch">
                {research.map(([name, r]) => {
                  const [tone, text] = RESEARCH_STATUS[r.status]
                  return (
                    <li key={name}>
                      <span className="app-dresearch__name">{skillLabel(name)}</span>
                      <Badge tone={tone}>{text}</Badge>
                      <span className="app-dresearch__at">{relativeIso(r.at)}</span>
                    </li>
                  )
                })}
              </ul>
            )}
          </DSection>
          {c.sources.length > 0 ? (
            <DSection title="출처">
              <ul className="app-sources">{c.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> <span>{monthDay(s.accessedAt)}</span></li>)}</ul>
            </DSection>
          ) : null}
        </aside>
      </div>
    </Drawer>
  )
}

function Verdict({ k, v }: { k: string; v: Company['verdicts']['growth'] }) {
  return (
    <div className="app-verdict">
      <span className="app-verdict__k">{k}</span>
      <span className="app-verdict__v"><Badge tone={verdictTone[v.value]}>{verdictLabel[v.value]}</Badge></span>
      <span className="app-verdict__why">{v.why || '근거가 아직 없습니다'}</span>
    </div>
  )
}
