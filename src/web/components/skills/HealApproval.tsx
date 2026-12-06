// 에이전트가 고친 스킬 판을 사람이 차이를 보고 승인한다. 고친 판이 없으면 아무것도 그리지 않는다
import { useState } from 'react'
import { ApiError, api, type HealOverride } from '../../lib/api.ts'
import { diffLines, refreshHeal, useHealOverrides } from '../../lib/heal.ts'
import { relativeIso } from '../../lib/format.ts'
import { Badge, Section } from '../ui.tsx'
import { useSave, SaveStatus } from '../forms.tsx'
import { useSkills } from './useSkills.ts'

// 409(보던 사이에 파일이 바뀜). ApiError에 status가 생기면 그것만 본다
const isConflict = (e: ApiError): boolean => e.status === 409

export function HealApproval() {
  const list = useHealOverrides()
  const skills = useSkills()
  if (list.length === 0) return null
  const label = (name: string) => skills?.find((s) => s.name === name)?.label ?? name
  return (
    <Section title="고친 판 승인" divided>
      <div className="app-heal">
        {list.map((o) => <HealItem key={o.skill} o={o} label={label(o.skill)} />)}
      </div>
    </Section>
  )
}

function HealItem({ o, label }: { o: HealOverride; label: string }) {
  const save = useSave()
  const state = o.approved ? ['success', '승인됨'] as const
    : o.changedSinceApproval ? ['warning', '승인 뒤에 바뀜'] as const
      : ['warning', '승인 대기'] as const
  const approve = () => {
    if (!o.sha) return
    void save.run(async () => {
      try {
        await api.approveHeal(o.skill, o.sha!)
      } catch (e) {
        if (e instanceof ApiError && isConflict(e)) {
          await refreshHeal()
          throw new Error('그사이 파일이 바뀌었습니다. 차이를 다시 보세요')
        }
        throw e
      }
      await refreshHeal()
    }, `${label} 고친 판을 승인했습니다`)
  }
  const revoke = () => void save.run(async () => { await api.revokeHeal(o.skill); await refreshHeal() }, `${label} 승인을 취소했습니다`)
  const lines = diffLines(o.diff)
  return (
    <article className="app-heal__item">
      <div className="app-heal__head">
        <span className="app-heal__name">{label}</span>
        <Badge tone={state[0]}>{state[1]}</Badge>
        {o.approvedAt ? <span className="app-saved">{relativeIso(o.approvedAt)} 승인</span> : null}
        <span style={{ flex: 1 }} />
        <SaveStatus state={save.state} />
        {o.approved || o.changedSinceApproval ? <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={revoke}>승인 취소</button> : null}
        <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" disabled={o.approved || !o.sha} onClick={approve}>승인</button>
      </div>
      {o.files.length > 0 ? <p className="app-heal__files">{o.files.join(', ')}</p> : null}
      {lines.length === 0 ? <p className="app-muted">원본과 차이가 없습니다.</p> : (
        <pre className="app-diff" tabIndex={0} aria-label={`${label} 원본과의 차이`}>
          {lines.map((l, i) => <span key={i} className={`app-diff__line app-diff__line--${l.kind}`}>{l.text || ' '}</span>)}
        </pre>
      )}
    </article>
  )
}
