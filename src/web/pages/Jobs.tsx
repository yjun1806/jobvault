import { useEffect, useMemo, useRef, useState } from 'react'
import { SourceTag } from '../components/SiteIcon.tsx'
import { JobFlags, jobFlags } from '../components/JobFlags.tsx'
import { HiringSteps, HiringTags } from '../components/Hiring.tsx'
import { X, CheckCircle, WarningCircle, Copy, MagnifyingGlass, BookmarkSimple, Clock, Prohibit, ArrowSquareOut, CaretDown, CaretUp } from '@phosphor-icons/react'
import { Drawer, DSection, PeekLink, DecisionStrip, usePeek } from '../components/Drawer.tsx'
import { api } from '../lib/api.ts'
import { useSave, useDebounced, SaveStatus } from '../components/forms.tsx'
import { todayIso } from '../lib/format.ts'
import type { Application, Job, VaultState } from '../lib/types.ts'
import { Badge, Fit, Chips, Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { daysUntil, experienceText, monthDay, monthDayTime } from '../lib/format.ts'
import { employmentLabel, outcomeLabel, outcomeTone, remoteLabel, stageLabel, triageLabel, verdictText, verdictTone } from '../lib/labels.ts'
import { Commute } from '../components/CommuteLazy.tsx'
import { placeLine, stationAccess, routeText } from '../lib/access.ts'
import { LOW_FIT_BELOW, isLowFit, neighborId, passesFilter, staleJobs, stepId, suggestAvoid, triagePatch, type Triage, type TriageFilter } from '../lib/triage.ts'
import { ApplyOriginalButton, AppliedAsk } from '../components/ApplyButtons.tsx'
import { AvoidSuggestions, RowTriage, SkipAsk, StaleBanner, TRIAGE_OPTS, type PickFn } from '../components/JobTriage.tsx'

const DISMISSED_KEY = 'jobvault.dismissedAvoid'
// 「넣지 않기」로 닫은 제안의 키. 저장된 값이 깨졌으면 빈 것으로 본다
function readDismissed(): Set<string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch { return new Set() }
}

type Filter = TriageFilter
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

  // 적합도가 낮은 공고는 「분류 전」과 「제외 빼고」에서만 목록 끝에 모은다
  const { main, low } = useMemo(() => {
    const group = filter === 'all' || filter === 'new'
    return { main: group ? rows.filter((j) => !isLowFit(j)) : rows, low: group ? rows.filter(isLowFit) : [] }
  }, [rows, filter])
  const [showLow, setShowLow] = useState(false)
  const shown = useMemo(() => (showLow ? [...main, ...low] : main), [main, low, showLow])

  const selected = selectedId ? state.jobs[selectedId] : undefined
  const duplicates = all.filter((j) => j.possibleDuplicateOf.length > 0)

  const save = useSave()
  const peek = usePeek()
  // 제외 이유를 묻는 동안은 서랍을 그 공고에 둔다. 이유를 고르거나 닫으면 advance로 넘어간다
  // 이 공고로 만든 지원 기록. 여러 건이면 가장 최근 것
  const appByJob = useMemo(() => {
    const m = new Map<string, Application>()
    for (const a of Object.values(state.applications)) {
      if (!a.jobId) continue
      const prev = m.get(a.jobId)
      if (!prev || (a.updatedAt ?? '') > (prev.updatedAt ?? '')) m.set(a.jobId, a)
    }
    return m
  }, [state.applications])
  const [ask, setAsk] = useState<{ id: string; rect: DOMRect | null; advance: string | null | undefined } | null>(null)
  const [dismissed, setDismissed] = useState(readDismissed)
  const prefs = state.singles.preferences
  const stale = useMemo(() => staleJobs(all, Date.now()), [all])
  const suggestion = useMemo(
    () => (prefs ? suggestAvoid({ jobs: all, skills: prefs.skills, avoid: prefs.avoid, dismissed }) : { stack: [], custom: [] }),
    [all, prefs, dismissed],
  )

  // 분류가 바뀐 뒤 지금 거르기에서 빠지면 선택은 다음 공고로 넘기고, 제외면 이유를 묻는다
  const afterPick = (job: Job, next: Triage, rect: DOMRect | null) => {
    // undefined: 넘어가지 않음, null: 남은 공고가 없어 서랍을 닫음
    const advance = job.id === selectedId && !passesFilter(filter, next) ? neighborId(shown.map((j) => j.id), job.id) : undefined
    if (next === 'skipped') { setAsk({ id: job.id, rect, advance }); return }
    goTo(advance)
  }
  const goTo = (advance: string | null | undefined) => {
    if (advance === undefined) return
    window.location.hash = advance ? href('jobs', advance) : href('jobs')
  }
  const closeAsk = () => { goTo(ask?.advance); setAsk(null) }
  const pick: PickFn = (job, v, rect) => {
    const patch = triagePatch(job.triage, v)
    afterPick(job, patch.triage, rect)
    void save.run(() => api.patchJob(job.id, patch), patch.triage === 'new' ? '분류를 풀었습니다' : `${triageLabel[patch.triage]}로 저장했습니다`)
  }
  const setReason = (reason: string) => {
    const target = ask ? state.jobs[ask.id] : undefined
    closeAsk()
    if (target?.triage === 'skipped') void save.run(() => api.patchJob(target.id, { skipReason: reason }), `제외 이유를 「${reason}」로 저장했습니다`)
  }
  const addAvoid = (items: { text: string }[]) => {
    if (!prefs) return
    const avoid = [...prefs.avoid, ...items.map((i) => i.text).filter((x) => !prefs.avoid.includes(x))]
    void save.run(() => api.putSingle('preferences', { ...prefs, avoid }), '피할 것에 넣었습니다')
  }
  const dismiss = (items: { key: string }[]) => {
    const next = new Set([...dismissed, ...items.map((i) => i.key)])
    try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...next])) } catch { /* 저장이 막혀도 이번 화면에서는 숨긴다 */ }
    setDismissed(next)
  }
  const moveStale = () => void save.run(async () => {
    for (const j of stale) await api.patchJob(j.id, { triage: 'later' })
  }, `${stale.length}건을 보류로 옮겼습니다`)

  // 입력 칸에 포커스가 없을 때: j/k(목록에서는 위아래 화살표도)로 선택 이동, i 관심, l 보류, x 제외, u 분류 풀기
  const live = useRef({ shown, selectedId, jobs: state.jobs, pick, asking: false, peeking: false })
  live.current = { shown, selectedId, jobs: state.jobs, pick, asking: ask !== null, peeking: peek.stack.length > 0 }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const L = live.current
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || L.asking || L.peeking) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('.ui-dialog')) return
      const sel = L.selectedId ? L.jobs[L.selectedId] : undefined
      const step = e.key === 'j' || (!sel && e.key === 'ArrowDown') ? 1 : e.key === 'k' || (!sel && e.key === 'ArrowUp') ? -1 : null
      if (step) {
        e.preventDefault()
        const to = stepId(L.shown.map((j) => j.id), L.selectedId, step)
        if (to && to !== L.selectedId) window.location.hash = href('jobs', to)
        return
      }
      if (!sel) return
      const target = ({ i: 'interested', l: 'later', x: 'skipped' } as const)[e.key as 'i' | 'l' | 'x']
      if (target) {
        e.preventDefault()
        L.pick(sel, target, document.querySelector('.app-dhead [data-kind="skipped"]')?.getBoundingClientRect() ?? null)
      } else if (e.key === 'u' && sel.triage !== 'new') {
        e.preventDefault()
        L.pick(sel, sel.triage, null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const renderRow = (j: Job) => {
    const app = appByJob.get(j.id)
    const place = placeLine(j.location.text, state.companies[j.companyId])
    const soon = j.deadline.date ? daysUntil(j.deadline.date) : null
    return (
      <tr key={j.id} className={`app-row${fresh(`jobs/${j.id}`) ? ' app-row--fresh' : ''}`} data-viewed={j.viewedAt ? 'true' : undefined} aria-selected={j.id === selectedId} onClick={() => { window.location.hash = href('jobs', j.id) }}>
        <td>
          <a className="app-link" href={href('jobs', j.id)}>
            <span className="ui-table__primary">{j.title}{j.viewedAt ? <span className="ui-sr-only">(열어 봄)</span> : null} <JobFlags job={j} /><HiringTags job={j} />{app ? <AppMark a={app} /> : null}</span>
            {place ? <span className="ui-table__sub">{place}</span> : null}
          </a>
        </td>
        <td className="app-co-cell" onClick={(e) => e.stopPropagation()}><CompanyVerdicts c={state.companies[j.companyId]} /></td>
        <td className="app-wide-only">{experienceText(j.experience)}</td>
        <td className="app-wide-only">{j.deadline.date ? <span style={soon !== null && soon <= 3 ? { color: 'var(--warning-text)', fontWeight: 500 } : undefined}>{monthDay(j.deadline.date)}</span> : j.deadline.rolling ? '상시' : '—'}</td>
        <td className="app-hide-narrow app-src-cell"><span className="app-chips">{j.sources.map((s) => <SourceTag key={s.url} site={s.site} />)}</span></td>
        <td><Fit score={j.fit?.score} /></td>
        <td className="app-hide-narrow app-rowact-cell"><RowTriage job={j} onPick={pick} /></td>
      </tr>
    )
  }

  if (all.length === 0) {
    return <Empty icon={MagnifyingGlass} title="아직 공고가 없습니다" text="위쪽의 「새 공고 찾기」를 누르거나, 에이전트에게 「새 공고 찾아 줘」라고 말해 보세요." />
  }

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">공고 {all.length}건</h2>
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
            <SaveStatus state={save.state} />
          </div>

          <StaleBanner count={stale.length} onMove={moveStale} />
          <AvoidSuggestions stack={suggestion.stack} custom={suggestion.custom} onAdd={addAvoid} onDismiss={dismiss} />
          {duplicates.length > 0 ? <DuplicateAlert pairs={duplicates.flatMap((d) => d.possibleDuplicateOf.filter((x) => state.jobs[x]).map((x) => [d, state.jobs[x]!] as const))} coName={coName} /> : null}

          <div className="app-tablebox">
            <table className="ui-table app-jobtable">
              <thead><tr><th scope="col" className="app-col-title">공고</th><th scope="col">회사</th><th scope="col" className="app-wide-only">경력</th><th scope="col" className="app-wide-only">마감</th><th scope="col" className="app-hide-narrow app-src-cell">출처</th><th scope="col">적합도</th><th scope="col" className="app-hide-narrow"><span className="ui-sr-only">분류</span></th></tr></thead>
              <tbody>
                {main.map(renderRow)}
                {low.length > 0 ? (
                  <tr className="app-lowrow">
                    <td colSpan={6}>
                      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" aria-expanded={showLow} onClick={() => setShowLow(!showLow)}>
                        {showLow ? <CaretUp size={16} aria-hidden /> : <CaretDown size={16} aria-hidden />}적합도 {LOW_FIT_BELOW}점 아래 {low.length}건
                      </button>
                    </td>
                  </tr>
                ) : null}
                {showLow ? low.map(renderRow) : null}
              </tbody>
            </table>
            {shown.length === 0 && low.length === 0 ? <Empty compact icon={MagnifyingGlass} title="조건에 맞는 공고가 없습니다" text="거르기를 바꾸거나 검색어를 지워 보세요." /> : null}
          </div>
        </div>

      </div>
      {selected ? <JobDrawer job={selected} state={state} onClose={() => { window.location.hash = href('jobs') }} onTriage={afterPick} /> : null}
      {ask ? <SkipAsk rect={ask.rect} onReason={setReason} onClose={closeAsk} /> : null}
    </>
  )
}

// 두 목록을 나란히 둘지: 길이가 비슷할 때만. 많이 다르면 짧은 쪽 아래가 비어 보여서 위아래로 쌓는다
function sideBySide(a: number, b: number): boolean {
  return a > 0 && b > 0 && Math.max(a, b) <= Math.min(a, b) * 1.6 + 1
}

// 공고 상세. 맨 위는 「지원할까?」에 답하는 판단 띠(적합도, 마감, 출퇴근, 회사 평판),
// 그 아래로 판단 근거, 하는 일, 자격, 회사를 읽는 차례로 둔다. 분류와 지원은 머리에 있어 어디서든 누른다
export function JobDrawer({ job, state, onClose, level, onTriage }: { job: Job; state: VaultState; onClose: () => void; level?: number; onTriage?: (job: Job, next: Triage, rect: DOMRect | null) => void }) {
  const company = state.companies[job.companyId]
  const flags = jobFlags(job)
  const changeFields = flags.isUp ? job.change!.fields : null
  // 열어 보면 NEW와 UP을 끈다. 바뀐 곳은 이 창을 여는 동안 보인다
  useEffect(() => {
    if (flags.isNew || flags.isUp) void api.markViewed(job.id).catch(() => {})
  }, [job.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const soon = job.deadline.date ? daysUntil(job.deadline.date) : null
  const limit = state.singles.preferences?.commute.maxMinutes ?? null
  const cm = company?.commute ?? null
  const rep = company?.verdicts.reputation
  const place = placeLine(job.location.text, company)
  const facts = ([
    ['경력', experienceText(job.experience)],
    ['고용 형태', employmentLabel[job.employmentType]],
    ['근무', remoteLabel[job.remote]],
    ['연봉', job.salaryText],
  ] as const).filter(([, v]) => v && v !== '—')
  return (
    <Drawer onClose={onClose} level={level} labelledBy={`job-title-${job.id}`} focusKey={job.id}>
      <header className="app-dhead">
        <div className="app-dhead__line">
          {job.sources.map((s) => <SourceTag key={s.url} site={s.site} href={s.url} />)}
          {flags.isClosed ? <Badge>마감</Badge> : null}
          {changeFields ? <Badge tone="info">바뀐 곳: {changeFields.join(', ')}</Badge> : null}
          <span style={{ flex: 1 }} />
          <button type="button" className="ui-drawer__close" aria-label="상세 닫기" onClick={onClose}><X size={20} /></button>
        </div>
        <h3 className="app-dhead__title" id={`job-title-${job.id}`}>{job.title}</h3>
        <p className="app-dhead__sub">
          <PeekLink item={{ kind: 'company', id: job.companyId }} href={href('companies', job.companyId)}>{company?.name ?? job.companyId}</PeekLink>
          {place ? `, ${place}` : ''}
        </p>
        <div className="app-dhead__actions">
          <TriageControl job={job} onTriage={onTriage} />
          <span style={{ flex: 1 }} />
          <ApplyButton job={job} state={state} />
        </div>
      </header>
      <div className="ui-drawer__body app-dbody">
        <DecisionStrip label="지원 판단" cells={[
          job.fit ? { k: '적합도', v: job.fit.score, tone: job.fit.score >= 80 ? 'good' : job.fit.score >= 55 ? 'none' : 'warn', sub: job.fit.gaps.length ? `걸리는 점 ${job.fit.gaps.length}개` : '걸리는 점 없음' } : { k: '적합도', v: '—', sub: '아직 매기지 않음' },
          job.deadline.date
            ? { k: '마감', v: soon !== null && soon < 0 ? '지남' : soon === 0 ? '오늘' : `${soon}`, unit: soon !== null && soon > 0 ? '일 남음' : undefined, tone: soon !== null && soon <= 7 ? 'warn' : 'none', sub: monthDay(job.deadline.date) }
            : { k: '마감', v: job.deadline.rolling ? '상시' : '—', sub: job.deadline.rolling ? '채용 시 마감' : '적혀 있지 않음' },
          cm ? { k: '출퇴근', v: cm.minutes, unit: '분', tone: limit !== null && cm.minutes > limit ? 'warn' : 'none', sub: stationAccess(company) ?? routeText(cm.route) } : { k: '출퇴근', v: '—', sub: '아직 재지 않음' },
          rep && rep.value !== 'unknown' ? { k: '회사 평판', v: verdictText('reputation', rep.value), tone: rep.value === 'good' ? 'good' : rep.value === 'weak' ? 'bad' : 'none', sub: rep.why } : { k: '회사 평판', v: '—', sub: company?.researchedAt ? '정보 없음' : '아직 조사 전' },
        ]} />
        {job.fit && (job.fit.reasons.length > 0 || job.fit.gaps.length > 0) ? (
          <div className="app-why">
            {job.fit.reasons.length > 0 ? <ul className="app-reasons app-reasons--plus" aria-label="맞는 점">{job.fit.reasons.map((r) => <li key={r}><CheckCircle size={16} className="ui-icon" aria-hidden />{r}</li>)}</ul> : null}
            {job.fit.gaps.length > 0 ? <ul className="app-reasons app-reasons--minus" aria-label="걸리는 점">{job.fit.gaps.map((r) => <li key={r}><WarningCircle size={16} className="ui-icon" aria-hidden />{r}</li>)}</ul> : null}
          </div>
        ) : null}

        <div className="app-read">
          {job.summary ? <p className="app-dlead">{job.summary}</p> : null}
          {facts.length > 0 ? <dl className="app-inline-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null}
          <DSection title="전형"><HiringSteps hiring={job.hiring} /></DSection>
          <DSection title="하는 일">
            {job.duties === null ? <p className="app-muted">아직 읽지 않았습니다. 다음 「공고 업데이트」 때 채웁니다.</p>
              : job.duties.length === 0 ? <p className="app-muted">공고에 따로 적혀 있지 않습니다.</p>
              : <ul className="app-dlist">{job.duties.map((r) => <li key={r}>{r}</li>)}</ul>}
          </DSection>
          {job.requirements.length > 0 || job.preferred.length > 0 ? (
            <div className={sideBySide(job.requirements.length, job.preferred.length) ? 'app-pair' : 'app-stack'}>
              <DSection title="자격 요건">{job.requirements.length ? <ul className="app-dlist">{job.requirements.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="app-muted">적혀 있지 않습니다.</p>}</DSection>
              <DSection title="우대 사항">{job.preferred.length ? <ul className="app-dlist">{job.preferred.map((r) => <li key={r}>{r}</li>)}</ul> : <p className="app-muted">적혀 있지 않습니다.</p>}</DSection>
            </div>
          ) : null}
          {job.stack.length > 0 ? <DSection title="기술"><Chips items={job.stack} /></DSection> : null}
        </div>

        {company ? (
          <section className="app-dcompany" aria-labelledby={`co-${job.id}`}>
            <div className="app-dsec__head">
              <h4 className="app-dsec__title" id={`co-${job.id}`}>{company.name}</h4>
              <PeekLink className="app-dsec__more" item={{ kind: 'company', id: company.id }} href={href('companies', company.id)}>회사 정보 전체 보기</PeekLink>
            </div>
            {company.summary ? <p className="app-dnote">{company.summary}</p> : null}
            <div className="app-dco__verdicts">
              {([['성장성', 'growth'], ['평판', 'reputation'], ['복지', 'benefits']] as const).map(([k, kind]) => { const v = company.verdicts[kind]; return (
                <span key={k} title={v.why || undefined}>{k} <Badge tone={verdictTone[v.value]}>{verdictText(kind, v.value)}</Badge></span>
              ) })}
            </div>
            <Commute company={company} state={state} />
          </section>
        ) : null}

        <div className="app-note-sec"><NoteEditor key={job.id} job={job} /></div>
      </div>
    </Drawer>
  )
}


function TriageControl({ job, onTriage }: { job: Job; onTriage?: (job: Job, next: Triage, rect: DOMRect | null) => void }) {
  const save = useSave()
  // 고른 분류를 다시 누르면 분류 전으로 돌린다
  const pick = (v: Triage, rect: DOMRect) => {
    const patch = triagePatch(job.triage, v)
    onTriage?.(job, patch.triage, rect)
    void save.run(() => api.patchJob(job.id, patch), patch.triage === 'new' ? '분류를 풀었습니다' : `${triageLabel[patch.triage]}로 저장했습니다`)
  }
  return (
    <div className="app-triage">
      <div className="app-triage__btns" role="group" aria-label="이 공고를 어떻게 할까요">
        {TRIAGE_OPTS.map(([v, label, Icon, key]) => (
          <button type="button" key={v} className="ui-btn ui-btn--secondary ui-btn--sm app-triage__btn" data-kind={v} aria-pressed={job.triage === v} aria-keyshortcuts={key} title={`${label} (${key})`} onClick={(e) => pick(v, e.currentTarget.getBoundingClientRect())}>
            <Icon size={16} weight={job.triage === v ? 'fill' : 'regular'} aria-hidden />{label}
          </button>
        ))}
      </div>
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
  const [later, setLater] = useState(false)
  const existing = Object.values(state.applications).find((a) => a.jobId === job.id)
  if (!existing) return <ApplyOriginalButton job={job} />
  if (existing.stage === 'preparing' && !later) return <AppliedAsk app={existing} onLater={() => setLater(true)} />
  return <a className="ui-btn ui-btn--primary" href={href('applications', existing.id)}>지원 기록 보기</a>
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

// 목록 줄의 회사 칸: 회사 이름과 평판, 성장성. 누르면 회사 상세가 공고 목록 위에 열린다. 판단에 마우스를 올리면 근거가 보인다
function CompanyVerdicts({ c }: { c: VaultState['companies'][string] | undefined }) {
  if (!c) return <span className="app-muted">—</span>
  return (
    <PeekLink className="app-colink" item={{ kind: 'company', id: c.id }} href={href('companies', c.id)}>
      <span className="app-colink__name">{c.name}</span>
      <VerdictLines c={c} />
    </PeekLink>
  )
}

function VerdictLines({ c }: { c: VaultState['companies'][string] }) {
  const rows = [['평판', c.verdicts.reputation, 'reputation'], ['성장', c.verdicts.growth, 'growth']] as const
  if (rows.every(([, v]) => v.value === 'unknown')) return <span className="app-muted">{c.researchedAt ? '정보 없음' : '조사 전'}</span>
  return (
    <span className="app-coverdict">
      {rows.map(([k, v, kind]) => (
        <span key={k} title={v.why || undefined}>
          <span className="app-coverdict__k">{k}</span>
          {v.value === 'unknown' ? <span className="app-muted">—</span> : <Badge tone={verdictTone[v.value]}>{verdictText(kind, v.value)}</Badge>}
        </span>
      ))}
    </span>
  )
}

// 목록 줄의 지원 표시: 준비 중이면 「지원 준비 중」, 그 뒤로는 단계나 결과
function AppMark({ a }: { a: Application }) {
  const text = a.result ? `지원 ${outcomeLabel[a.result.outcome]}` : a.stage === 'preparing' ? '지원 준비 중' : a.stage === 'applied' ? '지원함' : `지원 ${stageLabel[a.stage]}`
  const tone = a.result ? outcomeTone[a.result.outcome] : a.stage === 'preparing' ? 'neutral' : 'info'
  return <span className="app-appmark"><Badge tone={tone}>{text}</Badge></span>
}
