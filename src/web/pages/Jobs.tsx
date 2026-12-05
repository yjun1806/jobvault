import { useEffect, useMemo, useRef, useState } from 'react'
import { SourceTag } from '../components/SiteIcon.tsx'
import { JobFlags, jobFlags } from '../components/JobFlags.tsx'
import { X, CheckCircle, WarningCircle, Copy, MagnifyingGlass, BookmarkSimple, Clock, Prohibit, PaperPlaneTilt } from '@phosphor-icons/react'
import { api } from '../lib/api.ts'
import { useSave, useDebounced, SaveStatus, Segmented } from '../components/forms.tsx'
import { todayIso } from '../lib/format.ts'
import type { Job, VaultState } from '../lib/types.ts'
import { Badge, Fit, Meta, Chips, Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { daysUntil, experienceText, monthDay, monthDayTime } from '../lib/format.ts'
import { employmentLabel, remoteLabel, triageLabel } from '../lib/labels.ts'

type Filter = 'new' | 'interested' | 'later' | 'skipped' | 'all'
type Sort = 'fit' | 'due' | 'recent'

export function Jobs({ state, selectedId, fresh }: { state: VaultState; selectedId: string | null; fresh: (key: string) => boolean }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('fit')
  const [q, setQ] = useState('')
  const all = useMemo(() => Object.values(state.jobs).filter((j) => j.mergedInto === null), [state.jobs])
  const coName = (id: string) => state.companies[id]?.name ?? id

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { new: 0, interested: 0, later: 0, skipped: 0, all: all.length }
    for (const j of all) c[j.triage]++
    return c
  }, [all])

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = all
      .filter((j) => filter === 'all' ? j.triage !== 'skipped' : j.triage === filter)
      .filter((j) => !needle || [j.title, coName(j.companyId), ...j.stack].join(' ').toLowerCase().includes(needle))
    const due = (j: Job) => j.deadline.date ?? (j.deadline.rolling ? '9999' : '9998')
    return [...list].sort((a, b) =>
      sort === 'fit' ? (b.fit?.score ?? -1) - (a.fit?.score ?? -1)
        : sort === 'due' ? due(a).localeCompare(due(b))
          : b.createdAt.localeCompare(a.createdAt))
  }, [all, filter, sort, q, state.companies]) // eslint-disable-line react-hooks/exhaustive-deps

  const selected = selectedId ? state.jobs[selectedId] : undefined
  const duplicates = all.filter((j) => j.possibleDuplicateOf.length > 0)

  if (all.length === 0) {
    return <Empty icon={MagnifyingGlass} title="아직 공고가 없습니다" text="위쪽의 「새 공고 찾기」를 누르거나, 에이전트에게 「새 공고 찾아 줘」라고 말해 보세요." />
  }

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">공고 {all.length}건</h2>
          <p>같은 공고가 여러 사이트에 있으면 한 줄에 출처가 여러 개 붙습니다.</p>
        </div>
        {all.some((j) => { const f = jobFlags(j); return f.isNew || f.isUp }) ? (
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => void api.markAllViewed()}>NEW, UP 모두 본 것으로</button>
        ) : null}
      </div>
      <div className="app-split">
        <div className="app-split__list">
          <div className="app-toolbar">
            <div className="ui-input-wrap app-toolbar__grow">
              <MagnifyingGlass size={16} className="ui-icon" aria-hidden />
              <input className="ui-input ui-input--sm" type="search" placeholder="회사, 직무, 기술로 찾기" aria-label="공고 검색" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="ui-segmented ui-segmented--sm" role="radiogroup" aria-label="정렬">
              {(['fit', 'due', 'recent'] as Sort[]).map((s) => (
                <label className="ui-segmented__item" key={s}>
                  <input className="ui-segmented__input" type="radio" name="j-sort" checked={sort === s} onChange={() => setSort(s)} />
                  <span>{{ fit: '적합도순', due: '마감순', recent: '최근순' }[s]}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="app-toolbar" role="group" aria-label="내 판단으로 거르기">
            {(['all', 'new', 'interested', 'later', 'skipped'] as Filter[]).map((f) => (
              <button type="button" key={f} className="ui-tag ui-tag--filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f === 'all' ? `제외 빼고 ${counts.all - counts.skipped}` : `${triageLabel[f]} ${counts[f]}`}
              </button>
            ))}
          </div>

          {duplicates.length > 0 ? <DuplicateAlert pairs={duplicates.flatMap((d) => d.possibleDuplicateOf.filter((x) => state.jobs[x]).map((x) => [d, state.jobs[x]!] as const))} coName={coName} /> : null}

          <div className="app-tablebox">
            <table className="ui-table">
              <thead><tr><th scope="col">공고</th><th scope="col" className="app-wide-only">경력</th><th scope="col" className="app-wide-only">마감</th><th scope="col">출처</th><th scope="col">적합도</th></tr></thead>
              <tbody>
                {rows.map((j) => {
                  const soon = j.deadline.date ? daysUntil(j.deadline.date) : null
                  return (
                    <tr key={j.id} className={`app-row${fresh(`jobs/${j.id}`) ? ' app-row--fresh' : ''}`} aria-selected={j.id === selectedId} onClick={() => { window.location.hash = href('jobs', j.id) }}>
                      <td>
                        <a className="app-link" href={href('jobs', j.id)}>
                          <span className="ui-table__primary">{j.title} <JobFlags job={j} /></span>
                          <span className="ui-table__sub">{coName(j.companyId)}{j.location.text ? `, ${j.location.text}` : ''}</span>
                        </a>
                      </td>
                      <td className="app-wide-only">{experienceText(j.experience)}</td>
                      <td className="app-wide-only">{j.deadline.date ? <span style={soon !== null && soon <= 3 ? { color: 'var(--warning-text)', fontWeight: 500 } : undefined}>{monthDay(j.deadline.date)}</span> : j.deadline.rolling ? '상시' : '—'}</td>
                      <td><span className="app-chips">{j.sources.map((s) => <SourceTag key={s.url} site={s.site} />)}</span></td>
                      <td><Fit score={j.fit?.score} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {rows.length === 0 ? <Empty compact icon={MagnifyingGlass} title="조건에 맞는 공고가 없습니다" text="거르기를 바꾸거나 검색어를 지워 보세요." /> : null}
          </div>
        </div>

      </div>
      {selected ? <JobDrawer job={selected} state={state} /> : null}
    </>
  )
}

// 공고 상세: 사이트 전체를 덮는 오른쪽 서랍. 바깥을 누르거나 Esc로 닫는다(목록 주소로 돌아간다)
function JobDrawer({ job, state }: { job: Job; state: VaultState }) {
  const box = useRef<HTMLElement>(null)
  const close = () => { window.location.hash = href('jobs') }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = prev }
  }, [])
  useEffect(() => { box.current?.focus() }, [job.id])
  return (
    <div className="ui-overlay ui-overlay--drawer" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <section className="ui-drawer app-jobdrawer" role="dialog" aria-modal="true" aria-labelledby="job-title" tabIndex={-1} ref={box}>
        <JobDetail job={job} state={state} />
      </section>
    </div>
  )
}

function JobDetail({ job, state }: { job: Job; state: VaultState }) {
  const company = state.companies[job.companyId]
  const flags = jobFlags(job)
  const changeFields = flags.isUp ? job.change!.fields : null
  // 열어 보면 NEW와 UP을 끈다. 바뀐 곳은 이 창을 여는 동안 보인다
  useEffect(() => {
    if (flags.isNew || flags.isUp) void api.markViewed(job.id).catch(() => {})
  }, [job.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const soon = job.deadline.date ? daysUntil(job.deadline.date) : null
  return (
    <>
      <div className="app-panel__head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {job.sources.map((s) => <SourceTag key={s.url} site={s.site} />)}
          {soon !== null && soon >= 0 && soon <= 7 ? <Badge tone="warning">마감 {soon}일 남음</Badge> : null}
          {flags.isClosed ? <Badge>마감</Badge> : null}
          {changeFields ? <Badge tone="info">바뀐 곳: {changeFields.join(', ')}</Badge> : null}
          <span style={{ flex: 1 }} />
          <a className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" href={href('jobs')} aria-label="상세 닫기"><X size={16} /></a>
        </div>
        <h3 className="ui-heading ui-heading--2" id="job-title">{job.title}</h3>
        <div style={{ color: 'var(--text-2)', fontSize: 14 }}>
          <a href={href('companies', job.companyId)}>{company?.name ?? job.companyId}</a>
          {job.location.text ? `, ${job.location.text}` : ''}
          {company?.commute ? `, 출퇴근 ${company.commute.minutes}분` : ''}
        </div>
        <TriageControl job={job} />
      </div>
      <div className="ui-drawer__body app-jobdrawer__body">
        {job.fit ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <h4 className="ui-heading ui-heading--3" style={{ margin: 0 }}>적합도</h4>
              <Fit score={job.fit.score} />
            </div>
            <ul className="app-reasons app-reasons--plus">{job.fit.reasons.map((r) => <li key={r}><CheckCircle size={16} className="ui-icon" aria-hidden />{r}</li>)}</ul>
            {job.fit.gaps.length > 0 ? <ul className="app-reasons app-reasons--minus">{job.fit.gaps.map((r) => <li key={r}><WarningCircle size={16} className="ui-icon" aria-hidden />{r}</li>)}</ul> : null}
          </section>
        ) : <p className="app-muted">아직 적합도를 매기지 않았습니다.</p>}

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h4 className="ui-heading ui-heading--3" style={{ margin: 0 }}>공고 요약</h4>
          {job.summary ? <p style={{ margin: 0 }}>{job.summary}</p> : null}
          <Meta items={[
            ['경력', experienceText(job.experience)],
            ['고용 형태', employmentLabel[job.employmentType]],
            ['근무', remoteLabel[job.remote]],
            ['연봉', job.salaryText],
            ['기술', <Chips items={job.stack} />],
            ['마감', job.deadline.date ? monthDay(job.deadline.date) : job.deadline.rolling ? '상시' : null],
            ['찾은 때', monthDayTime(job.createdAt)],
          ]} />
        </section>

        {job.requirements.length > 0 || job.preferred.length > 0 ? (
          <div className="app-jobdrawer__cols">
            {job.requirements.length > 0 ? (
              <section><h4 className="ui-heading ui-heading--3" style={{ margin: '0 0 8px' }}>자격 요건</h4><ul className="app-exp__list">{job.requirements.map((r) => <li key={r}>{r}</li>)}</ul></section>
            ) : null}
            {job.preferred.length > 0 ? (
              <section><h4 className="ui-heading ui-heading--3" style={{ margin: '0 0 8px' }}>우대 사항</h4><ul className="app-exp__list">{job.preferred.map((r) => <li key={r}>{r}</li>)}</ul></section>
            ) : null}
          </div>
        ) : null}
        <NoteEditor key={job.id} job={job} />
      </div>
      <div className="ui-drawer__foot">
        {job.sources.map((s) => <a key={s.url} className="ui-btn ui-btn--secondary" href={s.url} target="_blank" rel="noreferrer noopener">{s.site} 원문 ↗</a>)}
        <span style={{ flex: 1 }} />
        <ApplyButton job={job} state={state} />
      </div>
    </>
  )
}

function TriageControl({ job }: { job: Job }) {
  const save = useSave()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
      <Segmented label="이 공고를 어떻게 할까요" value={job.triage === 'new' ? ('' as Job['triage']) : job.triage}
        options={[['interested', '관심', <BookmarkSimple size={16} aria-hidden />], ['later', '보류', <Clock size={16} aria-hidden />], ['skipped', '제외', <Prohibit size={16} aria-hidden />]]}
        onChange={(v) => void save.run(() => api.patchJob(job.id, { triage: v }), `${triageLabel[v]}로 저장했습니다`)} />
      <SaveStatus state={save.state} />
    </div>
  )
}

function NoteEditor({ job }: { job: Job }) {
  const [text, setText] = useState(job.note)
  const save = useSave()
  const push = useDebounced((v) => void save.run(() => api.patchJob(job.id, { note: v }), `jobs/${job.id}.json에 저장했습니다`))
  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={`note-${job.id}`}>내 메모</label>
      <textarea className="ui-input app-note" id={`note-${job.id}`} value={text} placeholder="지원 전에 할 일, 궁금한 점" onChange={(e) => { setText(e.target.value); push(e.target.value) }} />
      <div className="ui-field__help"><SaveStatus state={save.state} /></div>
    </div>
  )
}

function ApplyButton({ job, state }: { job: Job; state: VaultState }) {
  const save = useSave()
  const existing = Object.values(state.applications).find((a) => a.jobId === job.id)
  if (existing) return <a className="ui-btn ui-btn--secondary" href={href('applications', existing.id)}>지원 기록 보기</a>
  return (
    <>
      <SaveStatus state={save.state} />
      <button type="button" className="ui-btn ui-btn--primary" onClick={() => void save.run(async () => {
        const r = await api.addApplication({ companyId: job.companyId, title: job.title, jobId: job.id })
        window.location.hash = href('applications', r.id)
      }, '지원 기록을 만들었습니다')}><PaperPlaneTilt size={18} aria-hidden />지원 기록 만들기</button>
    </>
  )
}

function DuplicateAlert({ pairs, coName }: { pairs: (readonly [Job, Job])[]; coName: (id: string) => string }) {
  const save = useSave()
  return (
    <div className="ui-alert ui-alert--warning" role="status">
      <Copy size={20} aria-hidden />
      <div className="ui-alert__body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="ui-alert__title">같은 공고일까요?</div>
        {pairs.slice(0, 3).map(([a, b]) => {
          const src = (j: Job) => j.sources.map((x) => x.site).join(', ')
          return (
            <div key={`${a.id}-${b.id}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="ui-alert__text">{coName(a.companyId)} 「{b.title}」({src(b)})와 「{a.title}」({src(a)})의 회사가 같고 직무명이 비슷합니다.</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => void save.run(() => api.mergeJobs(b.id, a.id), '한 공고로 합쳤습니다')}>한 공고로 합치기</button>
                <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => void save.run(() => api.dismissDuplicate(a.id, b.id), '따로 두었습니다')}>따로 두기</button>
              </div>
            </div>
          )
        })}
        <SaveStatus state={save.state} />
      </div>
    </div>
  )
}
