import { useEffect, useState } from 'react'
import { Trash, Plus, MagnifyingGlass } from '@phosphor-icons/react'
import type { VaultState } from '../lib/types.ts'
import { api, type SkillInfo } from '../lib/api.ts'
import { Badge, Section, Empty } from '../components/ui.tsx'
import { useSave, SaveStatus, Switch, TextInput } from '../components/forms.tsx'
import { relativeIso } from '../lib/format.ts'

export function useSkills() {
  const [skills, setSkills] = useState<SkillInfo[] | null>(null)
  useEffect(() => {
    let alive = true
    void api.skills().then((s) => alive && setSkills(s))
    return () => { alive = false }
  }, [])
  return skills
}

export function Sources({ state, onRun }: { state: VaultState; onRun?: (kind: 'find-jobs' | 'research-company') => void }) {
  const skills = useSkills()
  const enabled = (name: string) => state.singles.sources?.skills[name]?.enabled ?? false
  const sourceSkills = (skills ?? []).filter((s) => s.kind === 'source')
  const companySkills = (skills ?? []).filter((s) => s.kind === 'company')
  const on = sourceSkills.filter((s) => enabled(s.name))
  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">공고를 찾는 곳 {sourceSkills.length}곳</h2>
          <p>사이트마다 조사 스킬이 하나씩 있습니다. 켜 둔 곳만 에이전트가 찾아봅니다. 새 사이트 스킬은 git pull로 받으면 여기에 나타납니다.</p>
        </div>
        {onRun ? (
          <button type="button" className="ui-btn ui-btn--primary ui-btn--lg" disabled={on.length === 0} onClick={() => onRun('find-jobs')}>
            <MagnifyingGlass size={18} aria-hidden />{on.length > 0 ? `켜 둔 ${on.length}곳에서 공고 찾기` : '켠 곳이 없습니다'}
          </button>
        ) : null}
      </div>
      <SkillGrid skills={sourceSkills} state={state} loading={skills === null} empty="아직 공고 조사 스킬이 없습니다." />
      <Section title="회사 조사" desc="관심 공고의 회사를 조사할 때 씁니다. 로그인이 필요한 곳은 ego lite 브라우저에 로그인돼 있어야 합니다." actions={onRun ? <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => onRun('research-company')}>관심 회사 조사하기</button> : undefined}>
        <SkillGrid skills={companySkills} state={state} loading={skills === null} empty="아직 회사 조사 스킬이 없습니다." />
      </Section>
      <Section title="지켜볼 회사" divided desc="이 회사들의 채용 페이지는 「회사 채용 페이지」 스킬이 따로 확인합니다. 주소를 모르면 비워 두세요. 에이전트가 찾아 채웁니다.">
        <Watchlist state={state} />
      </Section>
    </>
  )
}

export function SkillGrid({ skills, state, loading, empty }: { skills: SkillInfo[]; state: VaultState; loading: boolean; empty: string }) {
  const save = useSave()
  if (loading) return <div className="ui-skeleton" style={{ height: 120 }} aria-busy="true" />
  if (skills.length === 0) return <p className="app-muted">{empty}</p>
  return (
    <>
      <div className="app-srcgrid">
        {skills.map((s) => {
          const st = state.singles.sources?.skills[s.name]
          const login = st?.login.status
          return (
            <article className="app-src" key={s.name}>
              <div className="app-src__head">
                <span className="app-src__logo" aria-hidden>{s.label.slice(0, 1)}</span>
                <div style={{ flex: 1, minWidth: 0 }}><div className="app-src__name">{s.label}</div><div className="app-src__skill">{s.name}{s.local ? ' (내가 고친 판)' : ''}</div></div>
                <Switch label={`${s.label} 켜기`} checked={st?.enabled ?? false} onChange={(v) => void save.run(() => api.setSource(s.name, v), v ? `${s.label}을 켰습니다` : `${s.label}을 껐습니다`)} />
              </div>
              <div className="app-src__stats"><span>{s.description}</span></div>
              <div className="app-src__foot">
                {s.needs.includes('browser') ? <span className="ui-tag">ego lite 추천</span> : null}
                {s.needs.includes('login') ? (login === 'ok' ? <Badge tone="success">로그인됨</Badge> : login === 'login_required' ? <Badge tone="warning">로그인 필요</Badge> : <span className="ui-tag">로그인 필요</span>) : null}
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

export function Watchlist({ state }: { state: VaultState }) {
  const list = state.singles.watchlist?.companies ?? []
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const save = useSave()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {list.length === 0 ? <Empty compact icon={Plus} title="지켜볼 회사가 없습니다" text="가고 싶은 회사를 적어 두면 그 회사 채용 페이지의 새 공고도 찾습니다." /> : (
        <ul className="app-todo">
          {list.map((c) => (
            <li className="app-todo__row" key={c.name}>
              <div className="app-todo__what"><span className="app-todo__title">{c.name}</span><span className="app-todo__meta">{c.careersUrl ?? '채용 페이지 주소는 에이전트가 찾습니다'}</span></div>
              {c.lastCheckedAt ? <span className="app-saved">{relativeIso(c.lastCheckedAt)} 확인</span> : null}
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`${c.name} 빼기`} onClick={() => void save.run(() => api.removeWatch(c.name), '뺐습니다')}><Trash size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <form className="app-toolbar" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); void save.run(async () => { await api.addWatch(name, url); setName(''); setUrl('') }, '더했습니다') }}>
        <div style={{ flex: '1 1 180px' }}><TextInput label="회사 이름" value={name} onChange={setName} /></div>
        <div style={{ flex: '2 1 260px' }}><TextInput label="채용 페이지 주소" optional value={url} onChange={setUrl} placeholder="https://" /></div>
        <button type="submit" className="ui-btn ui-btn--secondary" disabled={!name.trim()}><Plus size={16} aria-hidden />더하기</button>
      </form>
      <SaveStatus state={save.state} />
    </div>
  )
}
