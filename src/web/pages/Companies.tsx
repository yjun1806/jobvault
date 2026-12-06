// 회사: 공고 목록과 같은 꼴의 표. 줄을 누르면 오른쪽 서랍에 상세가 열린다
import { useMemo, useState } from 'react'
import { Buildings, MagnifyingGlass, Question, X, ArrowsClockwise } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { Badge, Empty, Fit, Meta, Chips } from '../components/ui.tsx'
import { Drawer, DSection, PeekLink, DecisionStrip } from '../components/Drawer.tsx'
import { JobFlags } from '../components/JobFlags.tsx'
import { href } from '../lib/router.ts'
import { monthDay, relativeIso } from '../lib/format.ts'
import { verdictText, verdictTone, type VerdictKind } from '../lib/labels.ts'
import { useRunAgent } from '../components/Run.tsx'
import { useSkills } from './Sources.tsx'
import { Commute } from '../components/CommuteLazy.tsx'
import { stationAccess, routeText } from '../lib/access.ts'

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

function VerdictBadge({ kind, v }: { kind: VerdictKind; v: Company['verdicts']['growth']['value'] }) {
  return v === 'unknown' ? <span className="app-muted">—</span> : <Badge tone={verdictTone[v]}>{verdictText(kind, v)}</Badge>
}

const RESEARCH_STATUS = { ok: ['success', '조사함'], 'not-found': ['neutral', '찾지 못함'], 'login-required': ['warning', '로그인 필요'], failed: ['danger', '실패'] } as const

// 회사 상세. 맨 위는 판단 띠(성장성, 평판, 복지, 출퇴근), 그 아래로 출퇴근 경로, 이 회사 공고, 일하는 사람들의 평, 기본 정보 차례
export function CompanyDrawer({ c, state, onClose, level }: { c: Company; state: VaultState; onClose: () => void; level?: number }) {
  const run = useRunAgent()
  const skills = useSkills()
  const jobs = Object.values(state.jobs).filter((j) => j.companyId === c.id && j.mergedInto === null)
  const v = c.verdicts
  const research = Object.entries(c.research)
  const skillLabel = (name: string) => skills?.find((s) => s.name === name)?.label ?? name.replace(/^company-/, '')
  const limit = state.singles.preferences?.commute.maxMinutes ?? null
  const tone = (x: Company['verdicts']['growth']['value']) => (x === 'good' ? 'good' : x === 'weak' ? 'bad' : 'none') as 'good' | 'bad' | 'none'
  const cell = (k: string, x: Company['verdicts']['growth'], kind: VerdictKind) => ({ k, v: x.value === 'unknown' ? '—' : verdictText(kind, x.value), tone: tone(x.value), sub: x.why || (c.researchedAt ? '근거 없음' : '아직 조사 전') })
  const facts = ([
    ['설립', c.founded ? `${c.founded}년` : null],
    ['직원', c.size.employees !== null ? `${c.size.employees}명` : null],
    ['투자', c.funding],
    ['주소', c.address.text],
    ['다른 이름', c.aliases.length ? c.aliases.join(', ') : null],
  ] as const).filter(([, x]) => x)
  return (
    <Drawer onClose={onClose} level={level} labelledBy={`company-title-${c.id}`} focusKey={c.id}>
      <header className="app-dhead">
        <div className="app-dhead__line">
          {c.industry.map((x) => <span className="ui-tag" key={x}>{x}</span>)}
          <span style={{ flex: 1 }} />
          <button type="button" className="ui-drawer__close" aria-label="상세 닫기" onClick={onClose}><X size={20} /></button>
        </div>
        <h3 className="app-dhead__title" id={`company-title-${c.id}`}>{c.name}</h3>
        {c.summary ? <p className="app-dhead__sub">{c.summary}</p> : null}
        <div className="app-dhead__actions">
          <span className="app-saved">{c.researchedAt ? `${relativeIso(c.researchedAt)} 조사` : '아직 조사 전'}</span>
          <span style={{ flex: 1 }} />
          {c.homepage ? <a className="ui-btn ui-btn--ghost ui-btn--sm" href={c.homepage} target="_blank" rel="noreferrer noopener">홈페이지</a> : null}
          {jobs.length > 0 ? <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => run({ task: 'update-jobs', ids: jobs.map((j) => j.id) })}><ArrowsClockwise size={16} aria-hidden />이 회사 공고 업데이트</button> : null}
        </div>
      </header>
      <div className="ui-drawer__body app-dbody">
        <DecisionStrip label="회사 판단" cells={[
          cell('성장성', v.growth, 'growth'), cell('평판', v.reputation, 'reputation'), cell('복지', v.benefits, 'benefits'),
          c.commute ? { k: '출퇴근', v: c.commute.minutes, unit: '분', tone: limit !== null && c.commute.minutes > limit ? 'warn' : 'none', sub: stationAccess(c) ?? routeText(c.commute.route) } : { k: '출퇴근', v: '—', sub: '아직 재지 않음' },
        ]} />

        <DSection title="출퇴근"><Commute company={c} state={state} /></DSection>

        {c.benefits.length > 0 ? <DSection title="복지"><Benefits c={c} /></DSection> : null}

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

        {c.pros.length + c.cons.length > 0 ? (
          <div className={c.pros.length && c.cons.length && Math.max(c.pros.length, c.cons.length) <= Math.min(c.pros.length, c.cons.length) * 1.6 + 1 ? 'app-pair' : 'app-stack'}>
            <DSection title="자주 나오는 장점">{c.pros.length ? <ul className="app-dlist">{c.pros.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="app-muted">없습니다.</p>}</DSection>
            <DSection title="자주 나오는 단점">{c.cons.length ? <ul className="app-dlist">{c.cons.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="app-muted">없습니다.</p>}</DSection>
          </div>
        ) : null}
        {c.askInInterview.length > 0 ? (
          <DSection title="면접에서 확인할 것">
            <ul className="app-reasons">{c.askInInterview.map((x) => <li key={x}><Question size={16} className="ui-icon" aria-hidden />{x}</li>)}</ul>
          </DSection>
        ) : null}

        <DSection title="판단 근거">
          <div className="app-why">
            <Verdict kind="growth" k="성장성" v={v.growth} researched={c.researchedAt !== null} />
            <Verdict kind="reputation" k="평판" v={v.reputation} researched={c.researchedAt !== null} />
            <Verdict kind="benefits" k="복지" v={v.benefits} researched={c.researchedAt !== null} />
          </div>
        </DSection>

        <DSection title="출처별로 읽은 것">
          {research.length === 0 ? <p className="app-muted">아직 조사하지 않았습니다.</p> : (
            <ul className="app-dresearch">
              {research.map(([name, r]) => {
                const [t, text] = RESEARCH_STATUS[r.status]
                return (
                  <li key={name}>
                    <div className="app-dresearch__head"><span className="app-dresearch__name">{skillLabel(name)}</span><Badge tone={t}>{text}</Badge><span className="app-dresearch__at">{relativeIso(r.at)}</span></div>
                    {r.note ? <p className="app-dresearch__note">{r.note}</p> : null}
                  </li>
                )
              })}
            </ul>
          )}
          {c.sources.length > 0 ? <ul className="app-sources">{c.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a> <span>{monthDay(s.accessedAt)}</span></li>)}</ul> : null}
        </DSection>

        <DSection title="기본 정보">
          {facts.length ? <dl className="app-kvlist">{facts.map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl> : <p className="app-muted">아직 모릅니다.</p>}
        </DSection>
      </div>
    </Drawer>
  )
}

// 복지 항목을 종류별로 묶는다. 앞의 규칙부터 맞춰 본다(「성장지원 포인트」는 성장)
const PERK_GROUPS: [string, RegExp][] = [
  ['일하는 방식', /재택|원격|시차|유연|출퇴근|포괄임금|복장|수평|자율|근무/],
  ['성장', /교육|도서|강의|컨퍼런스|자기계발|성장|학습|세미나/],
  ['장비와 도구', /장비|노트북|모니터|맥북|도구|구독|소프트웨어/],
  ['휴가', /휴가|반차|휴직|연차|안식/],
  ['보상', /연봉|성과급|스톡옵션|상여|포인트|대출|인센티브|선물|보너스|주식/],
  ['생활', /식|간식|커피|검진|건강|보험|경조|통신|주차|기숙/],
]
function groupPerks(items: string[]): [string, string[]][] {
  const out = new Map<string, string[]>()
  for (const x of items) {
    const g = PERK_GROUPS.find(([, re]) => re.test(x))?.[0] ?? '그 밖에'
    out.set(g, [...(out.get(g) ?? []), x])
  }
  const order = [...PERK_GROUPS.map(([g]) => g), '그 밖에']
  return [...out.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
}

function Benefits({ c }: { c: Company }) {
  const v = c.verdicts.benefits
  if (c.benefits.length === 0) {
    return <p className="app-muted">{v.why || (c.researchedAt ? '확인된 복지가 없습니다.' : '아직 조사 전입니다.')}</p>
  }
  return (
    <>
      <dl className="app-perks">
        {groupPerks(c.benefits).map(([g, xs]) => (
          <div key={g}><dt>{g}</dt><dd>{xs.map((x) => <span className="app-perks__item" key={x}>{x}</span>)}</dd></div>
        ))}
      </dl>
      {v.sourceUrls[0] ? <p className="app-perks__src"><a href={v.sourceUrls[0]} target="_blank" rel="noreferrer noopener">근거 보기</a></p> : null}
    </>
  )
}

// 판단 하나의 전체 근거. 위 판단 띠는 두 줄로 줄여 보이고, 여기서 다 보인다
function Verdict({ kind, k, v, researched }: { kind: VerdictKind; k: string; v: Company['verdicts']['growth']; researched: boolean }) {
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
  return (
    <section className="app-why__item" aria-label={k}>
      <div className="app-why__head"><h4 className="app-why__k">{k}</h4><VerdictBadge kind={kind} v={v.value} /></div>
      <p className="app-why__text">{v.why || (researched ? '근거가 없습니다.' : '아직 조사 전입니다.')}</p>
      {v.sourceUrls.length ? <ul className="app-why__src">{v.sourceUrls.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer noopener">{host(u)}</a></li>)}</ul> : null}
    </section>
  )
}
