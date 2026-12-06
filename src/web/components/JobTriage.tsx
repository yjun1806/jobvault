// 공고 분류에 딸린 부품: 목록 줄의 분류 버튼, 제외 이유 고르기, 쌓인 이유로 하는 제안, 오래 둔 공고 안내
import { useEffect, useRef, useState } from 'react'
import { BookmarkSimple, Clock, Prohibit, Lightbulb, HourglassMedium } from '@phosphor-icons/react'
import type { Job } from '../lib/types.ts'
import { SKIP_REASONS, STALE_DAYS, type Triage } from '../lib/triage.ts'
import { triageLabel } from '../lib/labels.ts'

export const TRIAGE_OPTS = [
  ['interested', '관심', BookmarkSimple, 'i'],
  ['later', '보류', Clock, 'l'],
  ['skipped', '제외', Prohibit, 'x'],
] as const

export type PickFn = (job: Job, v: Triage, rect: DOMRect | null) => void

// 목록 줄 끝의 분류 버튼. 줄에 올리거나 포커스가 가면 보이고, 이미 고른 분류는 늘 보인다. 눌러도 줄은 열리지 않는다
export function RowTriage({ job, onPick }: { job: Job; onPick: PickFn }) {
  return (
    <span className="app-rowact" role="group" aria-label={`${job.title} 분류`}>
      {TRIAGE_OPTS.map(([v, label, Icon, key]) => (
        <span key={v} className="ui-tooltip-anchor app-rowact__tip">
          <button
            type="button" className="ui-btn ui-btn--ghost ui-btn--sm ui-btn--icon app-rowact__btn" data-kind={v}
            aria-label={label} aria-pressed={job.triage === v} aria-keyshortcuts={key}
            onClick={(e) => { e.stopPropagation(); onPick(job, v, e.currentTarget.getBoundingClientRect()) }}
          >
            <Icon size={16} weight={job.triage === v ? 'fill' : 'regular'} aria-hidden />
          </button>
          <span className="ui-tooltip" aria-hidden>{label} <span className="ui-kbd">{key.toUpperCase()}</span></span>
        </span>
      ))}
    </span>
  )
}

// 제외를 누르면 뜨는 작은 창. 이유를 고르지 않고 닫아도 제외는 이미 되어 있다
export function SkipAsk({ rect, onReason, onClose }: { rect: DOMRect | null; onReason: (reason: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [typing, setTyping] = useState(false)
  const [text, setText] = useState('')
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    box.current?.querySelector('button')?.focus()
    // 서랍보다 먼저 Esc를 받아 이 창만 닫는다
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current() } }
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) closeRef.current() }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('mousedown', onDown) }
  }, [])
  const W = 320
  const left = rect ? Math.min(Math.max(8, rect.left), Math.max(8, window.innerWidth - W - 8)) : Math.max(8, (window.innerWidth - W) / 2)
  const place = rect
    ? (rect.bottom + 8 + 200 > window.innerHeight ? { bottom: window.innerHeight - rect.top + 8 } : { top: rect.bottom + 8 })
    : { top: 120 }
  const submit = () => { const v = text.trim(); if (v) onReason(v) }
  return (
    <div ref={box} className="ui-popover" role="dialog" aria-label="제외한 이유" style={{ position: 'fixed', zIndex: 'var(--z-modal)', left, width: W, ...place }}>
      <h4 className="ui-popover__title">왜 제외했나요?</h4>
      <div className="ui-popover__body">
        {typing ? (
          <div className="app-skipask__own">
            <input className="ui-input ui-input--sm" aria-label="제외한 이유" maxLength={40} value={text} autoFocus placeholder="예: 재택 불가"
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }} />
            <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" disabled={!text.trim()} onClick={submit}>저장</button>
          </div>
        ) : (
          <div className="app-skipask__list">
            {SKIP_REASONS.map((r) => <button type="button" key={r} className="ui-tag ui-tag--filter" onClick={() => onReason(r)}>{r}</button>)}
            <button type="button" className="ui-tag ui-tag--filter" onClick={() => setTyping(true)}>직접 적기</button>
          </div>
        )}
      </div>
      <div className="ui-popover__foot"><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={onClose}>이유 없이 닫기</button></div>
    </div>
  )
}

type Item = { key: string; text: string; label: string }

// 제외 이유가 쌓였을 때 위쪽에 한 줄씩 보이는 제안
export function AvoidSuggestions({ stack, custom, onAdd, onDismiss }: { stack: Item[]; custom: Item[]; onAdd: (items: Item[]) => void; onDismiss: (items: Item[]) => void }) {
  const lines: { items: Item[]; text: string }[] = [
    ...(stack.length > 0 ? [{ items: stack, text: `${stack.map((i) => i.label).join(', ')} 위주 공고를 피할 것에 넣을까요?` }] : []),
    ...custom.map((c) => ({ items: [c], text: `「${c.text}」를 피할 것에 넣을까요?` })),
  ]
  if (lines.length === 0) return null
  return (
    <div className="ui-alert" role="status">
      <Lightbulb size={20} aria-hidden />
      <div className="ui-alert__body">
        {lines.map((l) => (
          <div key={l.items.map((i) => i.key).join('|')} className="app-banner__line">
            <span className="ui-alert__text">{l.text}</span>
            <span className="app-banner__btns">
              <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => onAdd(l.items)}>넣기</button>
              <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => onDismiss(l.items)}>넣지 않기</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function StaleBanner({ count, onMove }: { count: number; onMove: () => void }) {
  if (count === 0) return null
  return (
    <div className="ui-alert" role="status">
      <HourglassMedium size={20} aria-hidden />
      <div className="ui-alert__body">
        <div className="app-banner__line">
          <span className="ui-alert__text">{Math.round(STALE_DAYS / 7)}주 넘게 손대지 않은 공고 {count}건을 {triageLabel.later}로 옮길까요?</span>
          <span className="app-banner__btns"><button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={onMove}>옮기기</button></span>
        </div>
      </div>
    </div>
  )
}
