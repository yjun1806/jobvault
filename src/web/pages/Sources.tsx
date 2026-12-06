// 조사 설정: 켜고 끄고 더하는 것만 있다. 조사 실행은 위쪽 막대의 「새 공고 찾기」와 「공고 업데이트」 두 가지뿐이다.
//   공고 소스        사이트마다 켜기, 정렬, 사이트마다 새 공고 수
//   회사 채용 사이트  회사마다 채용 페이지(입력 하나로 더하기, 열린 공고 수, 찾은 주소 확인)
//   회사 평판과 정보  블라인드, 잡플래닛, 공개 정보. 켜 두면 공고 업데이트 때 아직 조사하지 않은 회사를 채운다
import { useEffect, useState } from 'react'
import { Trash, Plus, ArrowSquareOut, ArrowClockwise, Check } from '@phosphor-icons/react'
import { SiteLogo } from '../components/SiteIcon.tsx'
import type { VaultState } from '../lib/types.ts'
import { api, type SkillInfo, type Todo } from '../lib/api.ts'
import { Badge, Section } from '../components/ui.tsx'
import { useSave, SaveStatus, Switch, Segmented } from '../components/forms.tsx'
import { relativeIso } from '../lib/format.ts'

const CAREER_SKILL = 'source-career-pages'

export function useSkills() {
  const [skills, setSkills] = useState<SkillInfo[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.skills().then((s) => alive && setSkills(s))
    return () => { alive = false }
  }, [])
  return skills
}

export function Sources({ state }: { state: VaultState }) {
  const skills = useSkills()
  const [todo, setTodo] = useState<Todo | null>(null)
  // 회사 소스마다 「다음 업데이트 때 조사할 회사 수」를 보이려고 미리 보기를 읽는다. 켜고 끌 때마다 다시
  const sourcesAt = state.singles.sources?.updatedAt
  useEffect(() => { void api.todo('update-jobs').then(setTodo).catch(() => setTodo(null)) }, [sourcesAt])
  const jobSkills = (skills ?? []).filter((s) => s.kind === 'source' && s.name !== CAREER_SKILL)
  const companySkills = (skills ?? []).filter((s) => s.kind === 'company')
  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">조사 설정</h2>
          <p>켜 둔 소스만 「새 공고 찾기」와 「공고 업데이트」에서 씁니다.</p>
        </div>
      </div>
      <Section title="공고 소스" actions={<SearchOptions state={state} />}>
        <AutoRun state={state} />
        <SkillGrid skills={jobSkills} state={state} loading={skills === null} empty="아직 공고 소스 스킬이 없습니다. git pull로 받으면 나타납니다." />
      </Section>
      <Section title="회사 채용 사이트" divided actions={<CareerMasterSwitch state={state} />}>
        <CareerSites state={state} />
      </Section>
      <Section title="회사 평판과 정보" divided>
        <SkillGrid skills={companySkills} state={state} loading={skills === null} empty="아직 회사 소스 스킬이 없습니다." todo={todo} />
      </Section>
    </>
  )
}

// 정렬과 한 번에 조사할 공고 수. 대화로 시킬 때도 같은 값을 쓰도록 설정 파일에 둔다
function SearchOptions({ state }: { state: VaultState }) {
  const cur = state.singles.settings
  const search = cur?.search ?? { sort: 'latest' as const, limitPerSite: 30, limitPerRun: 30 }
  const save = useSave()
  const model = cur?.claudeModel ?? 'sonnet'
  const put = (next: Partial<typeof search>, nextModel = model) => void save.run(() => api.putSingle('settings', {
    defaultAgent: cur?.defaultAgent ?? null, browser: cur?.browser ?? 'ego-lite', mapSite: cur?.mapSite ?? 'naver', theme: cur?.theme ?? 'system',
    search: { ...search, ...next }, claudeModel: nextModel,
    schedule: cur?.schedule ?? { enabled: false, time: '09:00' }, notify: cur?.notify ?? true,
  }))
  return (
    <div className="app-searchopts">
      <Segmented size="sm" label="정렬" value={search.sort} onChange={(sort) => put({ sort })} options={[['latest', '최신순'], ['popular', '인기순']]} />
      <label className="app-searchopts__limit">
        <span>한 번에 조사할 공고</span>
        <select className="ui-select ui-select--sm" value={search.limitPerRun} onChange={(e) => put({ limitPerRun: Number(e.target.value) })}>
          {[10, 20, 30, 50].map((n) => <option key={n} value={n}>{n}건</option>)}
        </select>
      </label>
      {cur?.defaultAgent !== 'codex' ? (
        <label className="app-searchopts__limit">
          <span>판단에 쓰는 모델</span>
          <select className="ui-select ui-select--sm" value={model} onChange={(e) => put({}, e.target.value as 'sonnet' | 'opus')}>
            <option value="sonnet">Sonnet(빠름)</option>
            <option value="opus">Opus(꼼꼼함)</option>
          </select>
        </label>
      ) : null}
      <SaveStatus state={save.state} />
    </div>
  )
}

// 매일 자동으로 새 공고 찾기와 끝 알림. 설정 파일에 저장하고, 예약은 서버(src/server/scheduler.ts)가 한다
function AutoRun({ state }: { state: VaultState }) {
  const cur = state.singles.settings
  const schedule = cur?.schedule ?? { enabled: false, time: '09:00' }
  const notify = cur?.notify ?? true
  const save = useSave()
  const put = (next: { schedule?: typeof schedule; notify?: boolean }) => void save.run(() => api.putSingle('settings', {
    defaultAgent: cur?.defaultAgent ?? null, browser: cur?.browser ?? 'ego-lite', mapSite: cur?.mapSite ?? 'naver', theme: cur?.theme ?? 'system',
    search: cur?.search ?? { sort: 'latest', limitPerSite: 30, limitPerRun: 30 }, claudeModel: cur?.claudeModel ?? 'sonnet',
    schedule: next.schedule ?? schedule, notify: next.notify ?? notify,
  }))
  return (
    <div className="app-searchopts" style={{ marginBottom: 'var(--space-16)' }}>
      <span className="app-searchopts__limit">
        <span>매일 자동으로 찾기</span>
        <Switch label="매일 자동으로 새 공고 찾기" checked={schedule.enabled} onChange={(enabled) => put({ schedule: { ...schedule, enabled } })} />
      </span>
      <label className="app-searchopts__limit">
        <span>시각</span>
        <input className="ui-input ui-input--sm" type="time" style={{ width: 'auto' }} value={schedule.time} disabled={!schedule.enabled} aria-label="자동으로 찾는 시각"
          onChange={(e) => { if (/^\d{2}:\d{2}$/.test(e.target.value)) put({ schedule: { ...schedule, time: e.target.value } }) }} />
      </label>
      <span className="app-searchopts__limit">
        <span>끝나면 알림</span>
        <Switch label="조사가 끝나면 알림" checked={notify} onChange={(v) => put({ notify: v })} />
      </span>
      <span className="app-saved">구직관리가 켜져 있을 때만 돕니다</span>
      <SaveStatus state={save.state} />
    </div>
  )
}

export function SkillGrid({ skills, state, loading, empty, todo }: { skills: SkillInfo[]; state: VaultState; loading: boolean; empty: string; todo?: Todo | null }) {
  const save = useSave()
  if (loading) return <div className="ui-skeleton" style={{ height: 120 }} aria-busy="true" />
  if (skills.length === 0) return <p className="app-muted">{empty}</p>
  return (
    <>
      <div className="app-srcgrid">
        {skills.map((s) => {
          const st = state.singles.sources?.skills[s.name]
          const on = st?.enabled ?? false
          const login = st?.login.status
          const pending = todo ? todo.companies.filter((c) => c.skill === s.name).length + (todo.companiesLeft[s.name] ?? 0) : 0
          return (
            <article className="app-src" key={s.name}>
              <div className="app-src__head">
                <SiteLogo skill={s} label={s.label} />
                <div style={{ flex: 1, minWidth: 0 }}><div className="app-src__name">{s.label}</div>{s.local ? <div className="app-src__meta">내가 고친 판</div> : null}</div>
                <Switch label={`${s.label} 켜기`} checked={on} onChange={(v) => void save.run(() => api.setSource(s.name, v), v ? `${s.label}을 켰습니다` : `${s.label}을 껐습니다`)} />
              </div>
              <p className="app-src__desc">{s.summary}</p>
              <div className="app-src__foot">
                {s.needs.includes('login') ? (
                  <>
                    {login === 'ok' ? <Badge tone="success">로그인됨</Badge> : <Badge tone="warning">로그인 필요</Badge>}
                    {login !== 'ok' ? <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => void save.run(() => api.loginOpen(s.name), 'ego lite에 로그인 창을 열었습니다. 직접 로그인해 주세요')}><ArrowSquareOut size={14} aria-hidden />로그인 창 열기</button> : null}
                  </>
                ) : null}
                {on && s.kind === 'company' && pending > 0 ? <span className="app-saved">다음 업데이트 때 {pending}곳 조사</span> : null}
                {st?.lastRunAt ? <span className="app-saved">{relativeIso(st.lastRunAt)} 조사</span> : null}
              </div>
            </article>
          )
        })}
      </div>
      <SaveStatus state={save.state} />
    </>
  )
}

function CareerMasterSwitch({ state }: { state: VaultState }) {
  const save = useSave()
  const on = state.singles.sources?.skills[CAREER_SKILL]?.enabled ?? false
  return (
    <span className="app-searchopts__limit">
      <span>새 공고 찾기에 쓰기</span>
      <Switch label="회사 채용 사이트에서도 공고 찾기" checked={on} onChange={(v) => void save.run(() => api.setSource(CAREER_SKILL, v))} />
    </span>
  )
}

// 회사 채용 사이트: 입력 하나(회사 이름 또는 채용 페이지 주소)로 더한다. 주소면 바로 열린 공고 수를 확인한다
export function CareerSites({ state }: { state: VaultState }) {
  const list = state.singles.watchlist?.companies ?? []
  const masterOn = state.singles.sources?.skills[CAREER_SKILL]?.enabled ?? false
  const [input, setInput] = useState('')
  const [checking, setChecking] = useState<string[]>([])
  const save = useSave()
  const add = () => void save.run(async () => {
    const r = await api.addCareer(input)
    if (/^https?:/i.test(input.trim())) setChecking((c) => [...c, r.name])
    setInput('')
  }, '더했습니다')
  return (
    <div className="app-careers">
      {!masterOn && list.length > 0 ? <p className="app-muted">위 스위치가 꺼져 있어서 새 공고 찾기에서 이 목록을 읽지 않습니다.</p> : null}
      {list.length > 0 ? (
        <ul className="app-careers__list">
          {list.map((c) => {
            const isChecking = checking.includes(c.name) && c.openCount === null && c.checkError === null
            return (
              <li className="app-careers__row" key={c.name} data-off={c.enabled ? undefined : 'true'}>
                <div className="app-careers__what">
                  <span className="app-careers__name">{c.name}</span>
                  {c.careersUrl ? <a className="app-careers__url" href={c.careersUrl} target="_blank" rel="noreferrer noopener">{c.careersUrl.replace(/^https?:\/\//, '')}</a>
                    : c.suggestedUrl ? <span className="app-careers__url">찾은 주소: {c.suggestedUrl.replace(/^https?:\/\//, '')}</span>
                    : <span className="app-careers__url">주소는 다음 새 공고 찾기 때 에이전트가 찾습니다</span>}
                </div>
                <div className="app-careers__state">
                  {c.suggestedUrl && !c.careersUrl ? (
                    <>
                      <Badge tone="warning">주소 확인 필요</Badge>
                      <a className="ui-btn ui-btn--ghost ui-btn--sm" href={c.suggestedUrl} target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={14} aria-hidden />열어 보기</a>
                      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => void save.run(() => api.confirmCareer(c.name), '이 주소를 씁니다')}><Check size={14} aria-hidden />이 주소 쓰기</button>
                    </>
                  ) : isChecking ? <span className="app-saved"><span className="ui-spinner" aria-hidden />열린 공고 확인 중</span>
                    : c.checkError ? (
                      <>
                        <Badge tone="warning">읽지 못함</Badge>
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" title={c.checkError} onClick={() => { setChecking((x) => [...x, c.name]); void save.run(() => api.checkCareer(c.name)) }}><ArrowClockwise size={14} aria-hidden />다시 확인</button>
                      </>
                    ) : c.openCount !== null ? <span className="app-saved">열린 공고 {c.openCount}건</span> : null}
                </div>
                <Switch label={`${c.name} 켜기`} checked={c.enabled} onChange={(v) => void save.run(() => api.setCareerEnabled(c.name, v))} />
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`${c.name} 빼기`} onClick={() => void save.run(() => api.removeWatch(c.name), '뺐습니다')}><Trash size={16} /></button>
              </li>
            )
          })}
        </ul>
      ) : null}
      <form className="app-careers__add" onSubmit={(e) => { e.preventDefault(); if (input.trim()) add() }}>
        <input className="ui-input" aria-label="회사 이름 또는 채용 페이지 주소" placeholder="회사 이름 또는 채용 페이지 주소(예: https://boards.greenhouse.io/회사)" value={input} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="ui-btn ui-btn--secondary" disabled={!input.trim()}><Plus size={16} aria-hidden />더하기</button>
      </form>
      <SaveStatus state={save.state} />
    </div>
  )
}
