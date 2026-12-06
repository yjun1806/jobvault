import { useState } from 'react'
import { api } from '../lib/api.ts'
import { useSave, SaveStatus } from '../components/forms.tsx'
import { Kanban, ListBullets, FileText } from '@phosphor-icons/react'
import type { Application, VaultState } from '../lib/types.ts'
import { Badge, Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { isPassed, passRateByFit } from '../lib/passRate.ts'
import { daysUntil, monthDay, todayIso } from '../lib/format.ts'
import { outcomeLabel, outcomeTone, stageLabel, stageTone, type Tone } from '../lib/labels.ts'

export function Applications({ state, fresh }: { state: VaultState; fresh: (key: string) => boolean }) {
  const [view, setView] = useState<'board' | 'table'>('board')
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const save = useSave()
  const move = (id: string, to: Application['stage']) => {
    const a = state.applications[id]
    if (!a || a.stage === to) return
    // 끝남으로 옮길 때는 결과를 적어야 하므로 상세 화면으로 보낸다
    if (to === 'closed') {
      window.location.hash = href('applications', id)
      return
    }
    void save.run(() => api.patchApplication(id, { stage: to, appliedAt: a.appliedAt ?? (to === 'preparing' ? null : todayIso()), result: null }), `${stageLabel[to]}(으)로 옮겼습니다`)
  }
  const apps = Object.values(state.applications)
  const coName = (id: string) => state.companies[id]?.name ?? id
  const resumeLabel = (a: Application) => {
    const doc = a.documents.find((d) => d.kind === 'resume')
    if (!doc) return null
    return doc.resumeId ? (state.resumes[doc.resumeId]?.label ?? doc.label) : doc.label
  }

  if (apps.length === 0) {
    return <Empty icon={Kanban} title="아직 지원 기록이 없습니다" text="공고에서 지원 기록을 만들거나, 에이전트에게 「이 공고에 지원했어」라고 말해 보세요." />
  }

  const sent = apps.filter((a) => a.appliedAt !== null)
  const passed = sent.filter(isPassed)
  const bands = passRateByFit(apps, state.jobs)
  const interviewed = sent.filter((a) => ['interview', 'offer'].includes(a.stage) || (a.result && ['interview', 'offer'].includes(a.result.stageReached)))
  const offers = sent.filter((a) => a.stage === 'offer' || a.result?.outcome === 'offer-accepted' || a.result?.outcome === 'offer-declined')
  const quiet = apps.filter((a) => ['applied', 'screening'].includes(a.stage) && a.appliedAt && daysUntil(todayIso(), a.appliedAt) >= 10)

  const tag = (a: Application): { tone: Tone; text: string } =>
    a.result ? { tone: outcomeTone[a.result.outcome], text: outcomeLabel[a.result.outcome] } : { tone: stageTone[a.stage], text: a.stageNote || stageLabel[a.stage] }

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">지원 {apps.length}건</h2>
          <p>카드를 다른 단계로 끌어 놓으면 바로 저장됩니다. 진행 중 {apps.filter((a) => a.stage !== 'closed').length}건, 끝남 {apps.filter((a) => a.stage === 'closed').length}건</p>
        </div>
        <div className="ui-segmented" role="radiogroup" aria-label="보기 방식">
          <label className="ui-segmented__item"><input className="ui-segmented__input" type="radio" name="a-view" checked={view === 'board'} onChange={() => setView('board')} /><Kanban size={16} aria-hidden /><span>보드</span></label>
          <label className="ui-segmented__item"><input className="ui-segmented__input" type="radio" name="a-view" checked={view === 'table'} onChange={() => setView('table')} /><ListBullets size={16} aria-hidden /><span>표</span></label>
        </div>
      </div>

      <section className="app-pulse" aria-label="전형별로 넘어간 건수">
        <Step label="지원함" n={sent.length} sub={`준비 중 ${apps.length - sent.length}건 빼고`} />
        <Step label="서류 통과" n={passed.length} sub={sent.length ? `${Math.round((passed.length / sent.length) * 100)}%` : '—'} />
        <Step label="면접" n={interviewed.length} sub={passed.length ? `서류 통과의 ${Math.round((interviewed.length / passed.length) * 100)}%` : '—'} />
        <Step label="오퍼" n={offers.length} sub={offers.length ? '' : '아직 없음'} />
      </section>

      {bands ? (
        <div className="app-tablebox">
          <table className="ui-table">
            <thead><tr><th scope="col">적합도별 서류 통과</th><th scope="col">지원</th><th scope="col">서류 통과</th></tr></thead>
            <tbody>
              {bands.map((b) => (
                <tr key={b.label}>
                  <th scope="row" className="ui-table__primary">{b.label}</th>
                  <td>{b.applied}건</td>
                  <td>{b.passed}건</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {quiet.length > 0 ? (
        <div className="ui-alert ui-alert--warning" role="status">
          <div className="ui-alert__body">
            <div className="ui-alert__title">답이 오래 없는 지원 {quiet.length}건</div>
            <div className="ui-alert__text">{quiet.map((a) => `${coName(a.companyId)} ${daysUntil(todayIso(), a.appliedAt!)}일`).join(', ')}째 소식이 없습니다. 메일함을 확인하거나 담당자에게 진행 상황을 물어볼 수 있습니다.</div>
          </div>
        </div>
      ) : null}

      <SaveStatus state={save.state} />
      {view === 'board' ? (
        <div className="app-board" role="list" aria-label="지원 단계">
          {(Object.keys(stageLabel) as (keyof typeof stageLabel)[]).map((st) => {
            const lane = apps.filter((a) => a.stage === st)
            return (
              <section className="app-lane" role="listitem" key={st} aria-label={stageLabel[st]}>
                <div className="app-lane__head"><span>{stageLabel[st]}</span><span className="app-lane__count">{lane.length}</span></div>
                <div className={`app-lane__drop${over === st && dragging ? ' app-lane__drop--hint' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setOver(st) }}
                  onDragLeave={() => setOver((o) => (o === st ? null : o))}
                  onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); setOver(null); setDragging(null); if (id) move(id, st) }}>
                  {lane.map((a) => {
                    const t = tag(a)
                    return (
                      <a className={`app-card${dragging === a.id ? ' app-card--lifted' : fresh(`applications/${a.id}`) ? ' app-card--fresh' : ''}`} key={a.id} href={href('applications', a.id)}
                        draggable onDragStart={(e) => { e.dataTransfer.setData('text/plain', a.id); setDragging(a.id) }} onDragEnd={() => { setDragging(null); setOver(null) }}>
                        <span className="app-card__co">{coName(a.companyId)}</span>
                        <span className="app-card__title">{a.title}</span>
                        {a.next ? <span className="app-card__next">{a.next.due ? `${monthDay(a.next.due)} ` : ''}{a.next.what}</span> : null}
                        <span className="app-card__foot">
                          {st === 'closed' || a.stageNote ? <Badge tone={t.tone}>{t.text}</Badge> : null}
                          {a.appliedAt ? <span>{monthDay(a.appliedAt)} 지원</span> : null}
                          {resumeLabel(a) ? <span><FileText size={12} aria-hidden /> {resumeLabel(a)}</span> : null}
                        </span>
                      </a>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <div className="app-tablebox">
          <table className="ui-table">
            <thead><tr><th scope="col">지원</th><th scope="col">단계</th><th scope="col">낸 이력서</th><th scope="col">지원일</th><th scope="col">다음 할 일</th></tr></thead>
            <tbody>
              {[...apps].sort((a, b) => (b.appliedAt ?? '9999').localeCompare(a.appliedAt ?? '9999')).map((a) => {
                const t = tag(a)
                return (
                  <tr key={a.id}>
                    <td><a className="app-link" href={href('applications', a.id)}><span className="ui-table__primary">{coName(a.companyId)}</span><span className="ui-table__sub">{a.title}</span></a></td>
                    <td><Badge tone={t.tone}>{t.text}</Badge></td>
                    <td>{(() => {
                      const rid = a.documents.find((d) => d.kind === 'resume')?.resumeId
                      const label = resumeLabel(a)
                      if (!label) return <span className="app-muted">안 붙임</span>
                      return rid ? <a className="app-link" href={href('resumes', rid)}>{label}</a> : label
                    })()}</td>
                    <td>{monthDay(a.appliedAt)}</td>
                    <td>{a.next ? `${a.next.due ? `${monthDay(a.next.due)} ` : ''}${a.next.what}` : <span className="app-muted">—</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Step({ label, n, sub }: { label: string; n: number; sub: string }) {
  return (
    <div className="app-pulse__cell">
      <span className="app-pulse__label">{label}</span>
      <span className="app-pulse__num">{n}</span>
      <span className="app-pulse__sub">{sub}</span>
    </div>
  )
}
