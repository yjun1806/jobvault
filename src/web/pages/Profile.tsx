import { useRunAgent } from '../components/Run.tsx'
import { ResumeUploadBox } from './ProfileParts.tsx'
import type { Career, VaultState } from '../lib/types.ts'
import { Section } from '../components/ui.tsx'
import { MeForm, PreferencesForm } from '../components/profileForms.tsx'
import { monthDay } from '../lib/format.ts'

function FillButton({ disabled }: { disabled: boolean }) {
  const run = useRunAgent()
  return <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={disabled} onClick={() => run({ task: 'import-resume' })}>에이전트로 이력 채우기</button>
}

export function Profile({ state }: { state: VaultState }) {
  const { me, preferences, career } = state.singles
  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--display">{me?.name ?? '내 프로필'}</h2>
          <p>적합도는 이 이력과 찾는 조건으로 매깁니다. 모두 data 폴더에만 저장되고 밖으로 나가지 않습니다.</p>
        </div>
      </div>
      <div className="app-cols">
        <div className="app-cols__main">
          <Section title="이력서" desc="여러 판을 올려 둘 수 있습니다. 지원 기록에서 어떤 판으로 냈는지 고르면 그 사본이 지원 기록에 남습니다.">
            <ResumeList state={state} />
            <ResumeUploadBox />
          </Section>
          <Section title="경력과 프로젝트" divided desc="올린 이력서를 에이전트가 읽어 채웁니다. 이 저장소에서 띄운 에이전트에게 「이력서로 이력 채워 줘」라고 해도 됩니다." actions={<FillButton disabled={Object.keys(state.resumes).length === 0} />}>
            <CareerView career={career} />
          </Section>
        </div>
        <div className="app-cols__aside">
          <Section title="나에 대해">
            <MeForm key={me?.updatedAt ?? 'new'} me={me} />
          </Section>
        </div>
      </div>
      <Section title="찾는 조건" divided>
        <PreferencesForm key={preferences?.updatedAt ?? 'new'} prefs={preferences} />
      </Section>
    </>
  )
}

function ResumeList({ state }: { state: VaultState }) {
  const resumes = Object.values(state.resumes).sort((a, b) => b.date.localeCompare(a.date))
  const used = (id: string) => Object.values(state.applications).filter((a) => a.documents.some((d) => d.resumeId === id)).length
  if (resumes.length === 0) return <p className="app-muted">아직 올린 이력서가 없습니다.</p>
  return (
    <ul className="ui-upload__list">
      {resumes.map((r) => (
        <li className="ui-upload__item" key={r.id}>
          <div className="ui-upload__info">
            <span className="ui-upload__name">{r.label} {r.isSource ? <span className="ui-tag">이력의 원천</span> : null}</span>
            <span className="ui-upload__size">{monthDay(r.date)} 판, 지원 {used(r.id)}건에 냄</span>
          </div>
          {r.file ? <a className="ui-btn ui-btn--ghost ui-btn--sm" href={`/api/files/resumes/${r.id}/${encodeURIComponent(r.file)}`} target="_blank" rel="noreferrer">열기</a> : null}
        </li>
      ))}
    </ul>
  )
}

function CareerView({ career }: { career?: Career }) {
  if (!career || career.experiences.length + career.projects.length + career.education.length === 0) {
    return <p className="app-muted">아직 비어 있습니다.</p>
  }
  const period = (p: { start: string; end: string | null } | null) => (p ? `${p.start} ~ ${p.end ?? '지금'}` : '')
  return (
    <div>
      {career.experiences.map((x, i) => (
        <article className="app-exp" key={`e${i}`}>
          <span className="app-exp__when">{period(x.period)}</span>
          <div className="app-exp__body">
            <span className="app-exp__title">{x.company}, {x.role}</span>
            {x.summary ? <span>{x.summary}</span> : null}
            {x.achievements.length ? <ul className="app-exp__list">{x.achievements.map((a) => <li key={a}>{a}</li>)}</ul> : null}
            {x.skills.length ? <div className="app-chips">{x.skills.map((s) => <span className="ui-tag" key={s}>{s}</span>)}</div> : null}
          </div>
        </article>
      ))}
      {career.projects.map((x, i) => (
        <article className="app-exp" key={`p${i}`}>
          <span className="app-exp__when">{period(x.period)}</span>
          <div className="app-exp__body">
            <span className="app-exp__title">{x.name}</span>
            {x.summary ? <span>{x.summary}</span> : null}
            {x.achievements.length ? <ul className="app-exp__list">{x.achievements.map((a) => <li key={a}>{a}</li>)}</ul> : null}
          </div>
        </article>
      ))}
      {career.education.map((x, i) => (
        <article className="app-exp" key={`d${i}`}>
          <span className="app-exp__when">{period(x.period)}</span>
          <div className="app-exp__body"><span className="app-exp__title">{x.school} {x.major}</span></div>
        </article>
      ))}
    </div>
  )
}
