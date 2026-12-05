import { useState } from 'react'
import { FileText, Folder, NotePencil, Paperclip, Plus } from '@phosphor-icons/react'
import type { Application, VaultState } from '../lib/types.ts'
import { Badge, Section, Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { api } from '../lib/api.ts'
import { monthDay, monthDayTime, todayIso } from '../lib/format.ts'
import { outcomeLabel, outcomeTone, stageLabel, stageTone } from '../lib/labels.ts'
import { useSave, SaveStatus, Select, TextInput, TextArea, LinesInput } from '../components/forms.tsx'

type Stage = Application['stage']
const STAGES = Object.entries(stageLabel) as [Stage, string][]
const OUTCOMES = Object.entries(outcomeLabel) as [NonNullable<Application['result']>['outcome'], string][]

export function ApplicationDetail({ state, id }: { state: VaultState; id: string }) {
  const app = state.applications[id]
  if (!app) return <Empty icon={FileText} title="이 지원 기록을 찾지 못했습니다"><a className="ui-btn ui-btn--secondary" href={href('applications')}>지원 목록으로</a></Empty>
  return <Detail key={`${app.id}:${app.updatedAt}`} app={app} state={state} />
}

function Detail({ app, state }: { app: Application; state: VaultState }) {
  const company = state.companies[app.companyId]
  const job = app.jobId ? state.jobs[app.jobId] : undefined
  const save = useSave()
  const [form, setForm] = useState({
    stage: app.stage,
    stageNote: app.stageNote,
    appliedAt: app.appliedAt ?? '',
    channel: app.channel ?? '',
    contact: app.contact ?? '',
    expectedSalary: app.expectedSalary ?? '',
    nextWhat: app.next?.what ?? '',
    nextDue: app.next?.due ?? '',
    outcome: app.result?.outcome ?? 'rejected',
    resultAt: app.result?.at ?? todayIso(),
    reason: app.result?.reason ?? '',
    offer: app.result?.offer ?? '',
    worked: app.retro?.worked ?? [],
    improve: app.retro?.improve ?? [],
    lessons: app.retro?.lessons ?? [],
  })
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }))

  const submit = () => save.run(() => {
    const closed = form.stage === 'closed'
    const reached: Stage = app.result?.stageReached ?? (app.stage === 'closed' ? 'applied' : app.stage)
    return api.patchApplication(app.id, {
      stage: form.stage,
      stageNote: form.stageNote,
      appliedAt: form.appliedAt || (form.stage !== 'preparing' ? todayIso() : null),
      channel: form.channel || null,
      contact: form.contact || null,
      expectedSalary: form.expectedSalary || null,
      next: form.nextWhat ? { what: form.nextWhat, due: form.nextDue || null } : null,
      result: closed ? { outcome: form.outcome, at: form.resultAt, stageReached: reached, reason: form.reason, offer: form.offer || null } : null,
      retro: form.worked.length + form.improve.length + form.lessons.length > 0 ? { worked: form.worked, improve: form.improve, lessons: form.lessons } : null,
    })
  })

  const resumes = Object.values(state.resumes).sort((a, b) => b.date.localeCompare(a.date))
  const [pick, setPick] = useState(resumes[0]?.id ?? '')
  const attach = useSave()
  const [docLabel, setDocLabel] = useState('')
  const [docKind, setDocKind] = useState<'portfolio' | 'cover-letter' | 'answer' | 'other'>('portfolio')
  const [docFile, setDocFile] = useState<File | null>(null)

  const status = app.result ? { tone: outcomeTone[app.result.outcome], text: outcomeLabel[app.result.outcome] } : { tone: stageTone[app.stage], text: app.stageNote || stageLabel[app.stage] }

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <a href={href('applications')} className="app-saved">← 지원 목록</a>
          <div className="app-chips"><Badge tone={status.tone}>{status.text}</Badge>{app.channel ? <span className="ui-tag">{app.channel}</span> : null}</div>
          <h2 className="ui-heading ui-heading--1">{company?.name ?? app.companyId} {app.title}</h2>
          <p>{app.appliedAt ? `${monthDay(app.appliedAt)} 지원` : '아직 지원 전'}{app.next ? `, 다음 일정 ${app.next.due ? `${monthDay(app.next.due)} ` : ''}${app.next.what}` : ''}</p>
        </div>
        {job ? <a className="ui-btn ui-btn--secondary" href={href('jobs', job.id)}>공고 보기</a> : null}
        <a className="ui-btn ui-btn--secondary" href={href('companies', app.companyId)}>회사 조사</a>
      </div>

      <div className="app-cols">
        <div className="app-cols__main">
          <Section title="낸 서류" desc="지원할 때 낸 파일은 이 지원 기록에 사본으로 남습니다. 이력서를 나중에 고쳐도 여기는 바뀌지 않습니다.">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {app.documents.length === 0 ? <p className="app-muted">아직 붙인 서류가 없습니다.</p> : app.documents.map((d, i) => (
                <div className="app-card" key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  {d.kind === 'resume' ? <FileText size={20} aria-hidden /> : d.kind === 'portfolio' ? <Folder size={20} aria-hidden /> : <NotePencil size={20} aria-hidden />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="app-card__title">{d.label}</div>
                    <div className="app-card__foot">{monthDay(d.submittedAt)} 냄{d.file ? '' : ', 사본 파일 없음'}</div>
                  </div>
                  {d.file ? <a className="ui-btn ui-btn--ghost ui-btn--sm" href={`/api/files/applications/${app.id}/${encodeURIComponent(d.file)}`} target="_blank" rel="noreferrer">열기</a> : null}
                </div>
              ))}
            </div>
            <div className="app-toolbar" style={{ alignItems: 'flex-end' }}>
              {resumes.length > 0 ? (
                <>
                  <div style={{ flex: '1 1 260px' }}>
                    <Select label="낸 이력서" value={pick} onChange={setPick} options={resumes.map((r) => [r.id, `${r.label} (${monthDay(r.date)} 판)`])} />
                  </div>
                  <button type="button" className="ui-btn ui-btn--secondary" onClick={() => void attach.run(() => api.attachResume(app.id, pick, app.appliedAt ?? todayIso()), '이력서 사본을 붙였습니다')}>이 이력서로 냈음</button>
                </>
              ) : <p className="app-muted">이력서를 찾는 조건 화면에서 먼저 올리면 여기서 고를 수 있습니다.</p>}
            </div>
            <div className="app-toolbar" style={{ alignItems: 'flex-end' }}>
              <div style={{ width: 160 }}><Select label="다른 서류" value={docKind} onChange={setDocKind} options={[['portfolio', '포트폴리오'], ['cover-letter', '자기소개서'], ['answer', '지원서 답변'], ['other', '기타']]} /></div>
              <div style={{ flex: '1 1 200px' }}><TextInput label="이름" value={docLabel} onChange={setDocLabel} placeholder="예: 포트폴리오 12월판" /></div>
              <label className="ui-btn ui-btn--secondary app-filepick"><input type="file" className="ui-sr-only" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} /><Paperclip size={16} aria-hidden /><span className="app-filepick__name">{docFile ? docFile.name : '파일 고르기'}</span></label>
              <button type="button" className="ui-btn ui-btn--secondary" disabled={!docFile && !docLabel} onClick={() => {
                const fd = new FormData()
                fd.set('kind', docKind)
                fd.set('label', docLabel || docFile?.name || '서류')
                fd.set('submittedAt', app.appliedAt ?? todayIso())
                if (docFile) fd.set('file', docFile)
                void attach.run(() => api.addDocument(app.id, fd), '서류를 붙였습니다')
              }}><Plus size={16} aria-hidden />붙이기</button>
            </div>
            <SaveStatus state={attach.state} />
          </Section>

          <Section title="전형과 결과" divided>
            <div className="app-form">
              <Select label="단계" value={form.stage} onChange={(v) => set('stage', v)} options={STAGES} />
              <TextInput label="단계 메모" optional value={form.stageNote} onChange={(v) => set('stageNote', v)} placeholder="예: 2차 면접" />
              <TextInput label="지원일" type="date" optional value={form.appliedAt} onChange={(v) => set('appliedAt', v)} />
              <TextInput label="지원 경로" optional value={form.channel} onChange={(v) => set('channel', v)} placeholder="예: 원티드 지원하기" />
              <TextInput label="담당자" optional value={form.contact} onChange={(v) => set('contact', v)} />
              <TextInput label="적은 희망 연봉" optional value={form.expectedSalary} onChange={(v) => set('expectedSalary', v)} />
              <TextInput label="다음 할 일" optional value={form.nextWhat} onChange={(v) => set('nextWhat', v)} placeholder="예: 과제 제출" />
              <TextInput label="기한" type="date" optional value={form.nextDue} onChange={(v) => set('nextDue', v)} />
              {form.stage === 'closed' ? (
                <>
                  <Select label="결과" value={form.outcome} onChange={(v) => set('outcome', v)} options={OUTCOMES} />
                  <TextInput label="결과 날짜" type="date" value={form.resultAt} onChange={(v) => set('resultAt', v)} />
                  <TextArea label="이유나 안내받은 내용" optional value={form.reason} onChange={(v) => set('reason', v)} />
                  {form.outcome.startsWith('offer') ? <TextArea label="오퍼 조건" optional value={form.offer} onChange={(v) => set('offer', v)} placeholder="연봉, 입사일, 수습 등" /> : null}
                </>
              ) : null}
            </div>
          </Section>

          <Section title="회고" divided desc="끝난 지원에서 얻은 것. 에이전트가 다음 지원을 준비할 때 읽습니다.">
            <div className="app-form">
              <LinesInput label="잘된 것" optional value={form.worked} onChange={(v) => set('worked', v)} />
              <LinesInput label="고칠 것" optional value={form.improve} onChange={(v) => set('improve', v)} />
              <LinesInput label="다음에 적용할 것" optional value={form.lessons} onChange={(v) => set('lessons', v)} />
            </div>
          </Section>

          <div className="app-toolbar">
            <button type="button" className="ui-btn ui-btn--primary" onClick={() => void submit()}>저장</button>
            <SaveStatus state={save.state} />
          </div>
        </div>

        <div className="app-cols__aside">
          <Section title="기록">
            {app.events.length === 0 ? <p className="app-muted">아직 기록이 없습니다.</p> : (
              <ol className="ui-timeline">
                {[...app.events].sort((a, b) => b.at.localeCompare(a.at)).map((e, i) => (
                  <li className={`ui-timeline__item${e.tone === 'neutral' ? '' : ` ui-timeline__item--${e.tone}`}`} key={i}>
                    <span className="ui-timeline__dot" />
                    <div className="ui-timeline__body">
                      <time className="ui-timeline__time">{monthDayTime(e.at)}</time>
                      <p className="ui-timeline__title">{e.title}</p>
                      {e.note ? <p className="ui-timeline__desc">{e.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <EventAdder app={app} />
          </Section>
        </div>
      </div>
    </>
  )
}

function EventAdder({ app }: { app: Application }) {
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const save = useSave()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <TextInput label="기록 더하기" value={title} onChange={setTitle} placeholder="예: 1차 면접 일정 안내" />
      <TextInput label="내용" optional value={note} onChange={setNote} />
      <div className="app-toolbar">
        <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" disabled={!title.trim()} onClick={() => void save.run(async () => {
          const at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
          await api.patchApplication(app.id, { events: [...app.events, { at, title: title.trim(), note, tone: 'neutral' }] })
          setTitle('')
          setNote('')
        }, '기록했습니다')}>기록</button>
        <SaveStatus state={save.state} />
      </div>
    </div>
  )
}
