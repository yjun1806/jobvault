// 찾는 조건: 에이전트가 공고를 찾고 적합도를 매길 때 쓰는 입력을 모은 화면.
// 이 사이트는 이력서를 만들거나 고치는 곳이 아니다. 이력서는 「어느 판을 냈나」 기록과 적합도 재료로만 쓴다.
// 평소에는 읽기만 하고, 「고치기」를 누른 구역만 입력 칸으로 바뀐다
import { useState, type ReactNode } from 'react'
import { PencilSimple, UploadSimple } from '@phosphor-icons/react'
import { useRunAgent } from '../components/Run.tsx'
import { ResumeUploadBox } from './ProfileParts.tsx'
import type { Preferences, Me, VaultState } from '../lib/types.ts'
import { Section, Chips } from '../components/ui.tsx'
import { MeForm, PreferencesForm } from '../components/profileForms.tsx'
import { monthDay } from '../lib/format.ts'
import { employmentLabel } from '../lib/labels.ts'

const REMOTE = { any: '상관없음', prefer: '있으면 좋음', only: '원격만' } as const
const STAGE = { new: '신입', experienced: '경력', returning: '다시 시작' } as const

function EditButton({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={onClick}><PencilSimple size={14} aria-hidden />{label}</button>
}

export function Profile({ state }: { state: VaultState }) {
  const { me, preferences } = state.singles
  const [editing, setEditing] = useState<'prefs' | 'me' | null>(null)
  const close = () => setEditing(null)

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">찾는 조건</h2>
        </div>
      </div>

      <Section title="공고 조건" actions={editing !== 'prefs' ? <EditButton label="조건 고치기" onClick={() => setEditing('prefs')} /> : null}>
        {editing === 'prefs'
          ? <PreferencesForm key={preferences?.updatedAt ?? 'new'} prefs={preferences} onSaved={close} onBack={close} backLabel="취소" />
          : <PrefsView prefs={preferences} />}
      </Section>

      <Section title="나" divided actions={editing !== 'me' ? <EditButton label="고치기" onClick={() => setEditing('me')} /> : null}>
        {editing === 'me'
          ? <MeForm key={me?.updatedAt ?? 'new'} me={me} onSaved={close} onBack={close} backLabel="취소" />
          : <MeView me={me} state={state} />}
      </Section>

      <Section title="지원에 쓰는 이력서" divided actions={<UploadToggle />}>
        <ResumeList state={state} />
      </Section>
    </>
  )
}

// 조건 칸: 이름과 값. 값이 없으면 「정하지 않음」
function Tiles({ items }: { items: [string, ReactNode, boolean?][] }) {
  return (
    <dl className="app-tiles">
      {items.map(([k, v, wide]) => (
        <div className="app-tile" key={k} data-wide={wide ? 'true' : undefined}>
          <dt>{k}</dt>
          <dd>{v === null || v === undefined || v === '' ? <span className="app-muted">정하지 않음</span> : v}</dd>
        </div>
      ))}
    </dl>
  )
}

function PrefsView({ prefs }: { prefs?: Preferences }) {
  if (!prefs) return <p className="app-muted">아직 조건이 없습니다. 「조건 고치기」로 적어 주세요.</p>
  const r = prefs.experienceRange
  const years = r.min === r.max ? `${r.min}년` : `${r.min}\u2013${r.max}년`
  return (
    <Tiles items={[
      ['직무', prefs.roles.join(', ')],
      ['경력 조건', `${years} 공고${r.includeAny ? ', 경력 무관 포함' : ''}`],
      ['고용 형태', prefs.employmentTypes.map((t) => employmentLabel[t]).join(', ')],
      ['근무 지역', `${prefs.locations.join(', ') || '어디든'}, 원격 ${REMOTE[prefs.remote]}`],
      ['출퇴근', `${prefs.commute.from}에서 ${prefs.commute.mode === 'car' ? '자동차' : '대중교통'}로 ${prefs.commute.maxMinutes}분 안`],
      ['연봉 하한', prefs.salaryMin !== null ? `${prefs.salaryMin.toLocaleString('ko-KR')}만 원` : '보지 않음'],
      ['기술', prefs.skills.length ? <Chips items={prefs.skills} /> : null, true],
      ['피하고 싶은 것', prefs.avoid.length ? prefs.avoid.join(', ') : null, true],
    ]} />
  )
}

function MeView({ me, state }: { me?: Me; state: VaultState }) {
  const run = useRunAgent()
  const career = state.singles.career
  const counts = career ? [
    career.experiences.length ? `경력 ${career.experiences.length}곳` : null,
    career.projects.length ? `프로젝트 ${career.projects.length}개` : null,
    career.education.length ? `학력 ${career.education.length}개` : null,
  ].filter(Boolean).join(', ') : ''
  const hasResume = Object.keys(state.resumes).length > 0
  if (!me) return <p className="app-muted">아직 비어 있습니다.</p>
  return (
    <Tiles items={[
      ['이름', me.name],
      ['지금', me.stage === 'new' ? '신입' : `${STAGE[me.stage]} ${me.years}년`],
      ['적합도에 쓰는 이력', (
        <span className="app-profile__line">
          <span>{counts || '아직 없음'}</span>
          {hasResume ? <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => run({ task: 'import-resume' })}>이력서 다시 읽기</button> : null}
        </span>
      )],
      ['한 줄 소개', me.headline || null, true],
      ['기술', me.skills.length ? <Chips items={me.skills} /> : null, true],
    ]} />
  )
}

function UploadToggle() {
  const [open, setOpen] = useState(false)
  if (!open) return <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setOpen(true)}><UploadSimple size={14} aria-hidden />이력서 올리기</button>
  return (
    <div className="ui-overlay" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}>
      <section className="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-title">
        <div className="ui-dialog__head"><h2 className="ui-dialog__title" id="upload-title">이력서 올리기</h2></div>
        <div className="ui-dialog__body"><ResumeUploadBox onUploaded={() => setOpen(false)} /></div>
        <div className="ui-dialog__foot"><button type="button" className="ui-btn ui-btn--secondary" onClick={() => setOpen(false)}>닫기</button></div>
      </section>
    </div>
  )
}

function ResumeList({ state }: { state: VaultState }) {
  const resumes = Object.values(state.resumes).sort((a, b) => b.date.localeCompare(a.date))
  const used = (id: string) => Object.values(state.applications).filter((a) => a.documents.some((d) => d.resumeId === id)).length
  if (resumes.length === 0) return <p className="app-muted">올린 이력서가 없습니다. 지원할 때 어느 판을 냈는지 남기려면 올려 두세요.</p>
  return (
    <ul className="app-resumes">
      {resumes.map((r) => (
        <li className="app-resumes__row" key={r.id}>
          <span className="app-resumes__name">{r.label}{r.isSource ? <span className="ui-tag">기본</span> : null}</span>
          <span className="app-resumes__meta app-resumes__date">{monthDay(r.date)} 판</span>
          <span className="app-resumes__meta">{used(r.id) ? `지원 ${used(r.id)}건에 냄` : '아직 안 냄'}</span>
          {r.file ? <a className="ui-btn ui-btn--ghost ui-btn--sm" href={`/api/files/resumes/${r.id}/${encodeURIComponent(r.file)}`} target="_blank" rel="noreferrer">열기</a> : <span />}
        </li>
      ))}
    </ul>
  )
}
