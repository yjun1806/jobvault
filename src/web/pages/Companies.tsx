import { Buildings, TrendUp, WarningCircle, Question } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { Badge, Empty, Fit, Meta, Section, Chips } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { monthDay, monthDayTime } from '../lib/format.ts'
import { verdictLabel, verdictTone } from '../lib/labels.ts'
import { useRunAgent } from '../components/Run.tsx'

export function Companies({ state, selectedId }: { state: VaultState; selectedId: string | null }) {
  const list = Object.values(state.companies).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  const selected = selectedId ? state.companies[selectedId] : undefined
  if (selected) return <CompanyDetail c={selected} state={state} />
  if (list.length === 0) return <Empty icon={Buildings} title="아직 회사가 없습니다" text="공고를 찾으면 회사도 함께 생깁니다." />
  const jobsOf = (id: string) => Object.values(state.jobs).filter((j) => j.companyId === id && j.mergedInto === null)
  return (
    <>
      <div className="app-head"><div className="app-head__text"><h2 className="ui-heading ui-heading--1">회사 {list.length}곳</h2></div></div>
      <div className="app-srcgrid">
        {list.map((c) => (
          <a className="app-src app-link" key={c.id} href={href('companies', c.id)}>
            <div className="app-src__head">
              <span className="app-src__logo" aria-hidden>{c.name.slice(0, 1)}</span>
              <div style={{ flex: 1, minWidth: 0 }}><div className="app-src__name">{c.name}</div><div className="app-src__skill">{c.industry.join(', ') || '분야 미상'}</div></div>
            </div>
            <div className="app-src__stats">
              <span>공고 <b>{jobsOf(c.id).length}</b></span>
              {c.commute ? <span>출퇴근 <b>{c.commute.minutes}</b>분</span> : null}
            </div>
            <div className="app-src__foot">
              {c.researchedAt ? <Badge tone={verdictTone[c.verdicts.reputation.value]}>평판 {verdictLabel[c.verdicts.reputation.value]}</Badge> : <span className="app-saved">아직 조사 전</span>}
            </div>
          </a>
        ))}
      </div>
    </>
  )
}

function CompanyDetail({ c, state }: { c: Company; state: VaultState }) {
  const run = useRunAgent()
  const jobs = Object.values(state.jobs).filter((j) => j.companyId === c.id && j.mergedInto === null)
  const v = c.verdicts
  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <a href={href('companies')} className="app-saved">← 회사 목록</a>
          <h2 className="ui-heading ui-heading--display">{c.name}</h2>
          {c.summary ? <p>{c.summary}</p> : null}
          <div className="app-chips" style={{ marginTop: 8 }}>
            {c.industry.map((x) => <span className="ui-tag" key={x}>{x}</span>)}
            {c.funding ? <span className="ui-tag">{c.funding}</span> : null}
            {c.size.employees !== null ? <span className="ui-tag">직원 {c.size.employees}명</span> : null}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <button type="button" className="ui-btn ui-btn--secondary" onClick={() => run({ task: 'research-company', target: `${c.name} (companies/${c.id}.json)` })}>{c.researchedAt ? '다시 조사하기' : '조사하기'}</button>
          <span className="app-saved">{c.researchedAt ? `${monthDayTime(c.researchedAt)} 조사` : '아직 조사 전'}</span>
        </div>
      </div>

      <section className="app-verdicts" aria-label="한눈에 보는 판단">
        <Verdict k="성장성" v={v.growth} />
        <Verdict k="평판" v={v.reputation} />
        <Verdict k="복지" v={v.benefits} />
        <div className="app-verdict">
          <span className="app-verdict__k">출퇴근</span>
          <span className="app-verdict__v">{c.commute ? `${c.commute.minutes}분` : '—'}</span>
          <span className="app-verdict__why">{c.commute ? `${c.commute.from}에서, ${c.commute.route}` : '아직 재지 않았습니다'}</span>
        </div>
      </section>

      <div className="app-cols">
        <div className="app-cols__main">
          {c.pros.length + c.cons.length > 0 ? (
            <Section title="일하는 사람들의 평" desc="리뷰를 요약한 것입니다. 원문은 옮기지 않습니다.">
              <div className="app-cols" style={{ gap: 24 }}>
                <div style={{ flex: '1 1 240px' }}><h4 className="ui-heading ui-heading--3" style={{ margin: '0 0 8px' }}>자주 나오는 장점</h4><ul className="app-exp__list">{c.pros.map((x) => <li key={x}>{x}</li>)}</ul></div>
                <div style={{ flex: '1 1 240px' }}><h4 className="ui-heading ui-heading--3" style={{ margin: '0 0 8px' }}>자주 나오는 단점</h4><ul className="app-exp__list">{c.cons.map((x) => <li key={x}>{x}</li>)}</ul></div>
              </div>
            </Section>
          ) : null}
          {c.askInInterview.length > 0 ? (
            <Section title="면접에서 확인할 것" divided>
              <ul className="app-reasons">{c.askInInterview.map((x) => <li key={x}><Question size={16} className="ui-icon" aria-hidden />{x}</li>)}</ul>
            </Section>
          ) : null}
          <Section title="이 회사 공고" divided>
            {jobs.length === 0 ? <p className="app-muted">지금 보고 있는 공고가 없습니다.</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {jobs.map((j) => (
                  <a className="app-card" href={href('jobs', j.id)} key={j.id}>
                    <span className="app-card__title">{j.title}</span>
                    <span className="app-card__foot"><Fit score={j.fit?.score} /><span>{j.deadline.date ? `${monthDay(j.deadline.date)} 마감` : j.deadline.rolling ? '상시' : ''}</span></span>
                  </a>
                ))}
              </div>
            )}
          </Section>
        </div>
        <div className="app-cols__aside">
          <section className="ui-card">
            <div className="ui-card__head"><h3 className="ui-card__title">기본 정보</h3></div>
            <Meta items={[
              ['설립', c.founded ? `${c.founded}년` : null],
              ['직원', c.size.employees !== null ? `${c.size.employees}명${c.size.asOf ? ` (${monthDay(c.size.asOf)} 기준)` : ''}` : null],
              ['주소', c.address.text],
              ['다른 이름', c.aliases.length ? <Chips items={c.aliases} /> : null],
              ['홈페이지', c.homepage ? <a href={c.homepage} target="_blank" rel="noreferrer noopener">{new URL(c.homepage).host} ↗</a> : null],
            ]} />
          </section>
          {c.sources.length > 0 ? (
            <section className="ui-card">
              <div className="ui-card__head"><h3 className="ui-card__title">출처</h3></div>
              <ul className="app-sources">{c.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer noopener">{s.title} ↗</a> <span>{monthDay(s.accessedAt)}</span></li>)}</ul>
            </section>
          ) : null}
        </div>
      </div>
    </>
  )
}

function Verdict({ k, v }: { k: string; v: Company['verdicts']['growth'] }) {
  const Icon = v.value === 'good' ? TrendUp : v.value === 'weak' ? WarningCircle : null
  return (
    <div className="app-verdict">
      <span className="app-verdict__k">{k}</span>
      <span className="app-verdict__v"><Badge tone={verdictTone[v.value]}>{verdictLabel[v.value]}</Badge>{Icon ? null : null}</span>
      <span className="app-verdict__why">{v.why || '근거가 아직 없습니다'}</span>
    </div>
  )
}
