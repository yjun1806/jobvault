// 이력서: 올린 판과, 그 판으로 낸 지원을 함께 본다.
// 이 사이트는 이력서를 만들거나 고치는 곳이 아니다. 「어느 판을 어디에 냈나」를 남기고, 기본 판을 적합도 재료로 쓴다
import { useState } from 'react'
import { FileText, UploadSimple } from '@phosphor-icons/react'
import { ResumeUploadBox } from './ProfileParts.tsx'
import { useRunAgent } from '../components/Run.tsx'
import { Badge, Empty } from '../components/ui.tsx'
import { monthDay } from '../lib/format.ts'
import { stageLabel, stageTone, outcomeLabel, outcomeTone } from '../lib/labels.ts'
import type { Application, Resume, VaultState } from '../lib/types.ts'

export function Resumes({ state }: { state: VaultState }) {
  const run = useRunAgent()
  const resumes = Object.values(state.resumes).sort((a, b) => b.date.localeCompare(a.date))
  const hasSource = resumes.some((r) => r.isSource)
  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">이력서</h2>
        </div>
        <div className="app-head__actions">
          {hasSource ? <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => run({ task: 'import-resume' })}>기본 판 다시 읽기</button> : null}
          <UploadToggle />
        </div>
      </div>
      {resumes.length === 0
        ? <Empty icon={FileText} title="올린 이력서가 없습니다" text="지원할 때 어느 판을 냈는지 남기려면 올려 두세요. 기본 판은 적합도를 매길 때 이력으로 읽습니다." />
        : <div className="app-cv-list">{resumes.map((r) => <ResumeCard key={r.id} r={r} state={state} />)}</div>}
    </>
  )
}

function ResumeCard({ r, state }: { r: Resume; state: VaultState }) {
  // 이 판을 낸 지원: 서류 목록에 이 판이 붙은 것. 낸 날 최근 순
  const apps = Object.values(state.applications)
    .flatMap((a) => a.documents.filter((d) => d.resumeId === r.id).map((d) => ({ a, at: d.submittedAt })))
    .sort((x, y) => y.at.localeCompare(x.at))
  const live = apps.filter(({ a }) => !a.result).length
  return (
    <section className="app-cv" aria-labelledby={`cv-${r.id}`}>
      <header className="app-cv__head">
        <div className="app-cv__title">
          <h3 id={`cv-${r.id}`} className="ui-heading ui-heading--3">{r.label}</h3>
          {r.isSource ? <span className="ui-tag">기본</span> : null}
        </div>
        <p className="app-cv__meta">
          {monthDay(r.date)} 판
          {apps.length ? `, 지원 ${apps.length}건에 냄${live ? `(진행 중 ${live}건)` : ''}` : ', 아직 낸 곳 없음'}
        </p>
        {r.file ? <a className="ui-btn ui-btn--secondary ui-btn--sm" href={`/api/files/resumes/${r.id}/${encodeURIComponent(r.file)}`} target="_blank" rel="noreferrer">파일 열기</a> : null}
      </header>
      {r.note ? <p className="app-cv__note">{r.note}</p> : null}
      {apps.length ? (
        <ul className="app-cv__apps">
          {apps.map(({ a, at }) => <AppRow key={`${a.id}-${at}`} a={a} at={at} state={state} />)}
        </ul>
      ) : null}
    </section>
  )
}

function AppRow({ a, at, state }: { a: Application; at: string; state: VaultState }) {
  const company = state.companies[a.companyId]?.name ?? a.companyId
  return (
    <li>
      <a className="app-cv__app" href={`#/applications/${a.id}`}>
        <span className="app-cv__app-name"><strong>{company}</strong><span>{a.title}</span></span>
        <span className="app-cv__app-date">{monthDay(at)} 냄</span>
        {a.result
          ? <Badge tone={outcomeTone[a.result.outcome]}>{outcomeLabel[a.result.outcome]}</Badge>
          : <Badge tone={stageTone[a.stage]}>{stageLabel[a.stage]}</Badge>}
      </a>
    </li>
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
