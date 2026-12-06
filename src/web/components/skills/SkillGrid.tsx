// 사이트 소스마다 켜고 끄는 카드 묶음. 조사 설정과 처음 설정이 함께 쓴다
import { ArrowSquareOut } from '@phosphor-icons/react'
import { SiteLogo } from '../SiteIcon.tsx'
import type { VaultState } from '../../lib/types.ts'
import { api, type HealOverride, type SkillInfo, type Todo } from '../../lib/api.ts'
import { Badge } from '../ui.tsx'
import { useSave, SaveStatus, Switch } from '../forms.tsx'
import { relativeIso } from '../../lib/format.ts'
import { useHealOverrides } from '../../lib/heal.ts'

// 승인된 고친 판만 쓰이므로 「내가 고친 판」은 승인됐을 때만, 승인 전이면 대기로 적는다
const healNote = (o: HealOverride | undefined) => (!o ? null : o.approved ? '내가 고친 판' : '고친 판 승인 대기')

export function SkillGrid({ skills, state, loading, empty, todo }: { skills: SkillInfo[]; state: VaultState; loading: boolean; empty: string; todo?: Todo | null }) {
  const save = useSave()
  const heal = useHealOverrides()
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
                <div style={{ flex: 1, minWidth: 0 }}><div className="app-src__name">{s.label}</div>{healNote(heal.find((o) => o.skill === s.name)) ? <div className="app-src__meta">{healNote(heal.find((o) => o.skill === s.name))}</div> : null}</div>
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
