// 입력 칸과 저장 상태. 생김새는 ui-field, ui-input 클래스
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, WarningCircle } from '@phosphor-icons/react'
import { errorText } from '../lib/api.ts'

export type SaveState = { status: 'idle' | 'saving' | 'saved' | 'error'; message: string }

export function useSave() {
  const [state, setState] = useState<SaveState>({ status: 'idle', message: '' })
  const run = useCallback(async (fn: () => Promise<unknown>, savedText = '저장했습니다') => {
    setState({ status: 'saving', message: '저장하는 중' })
    try {
      await fn()
      setState({ status: 'saved', message: savedText })
      return true
    } catch (e) {
      setState({ status: 'error', message: errorText(e) })
      return false
    }
  }, [])
  return { state, run }
}

// 멈추고 잠깐 뒤에 저장(메모처럼 계속 치는 칸)
export function useDebounced(fn: (v: string) => void, ms = 700) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null)
  return (v: string) => {
    if (t.current) clearTimeout(t.current)
    t.current = setTimeout(() => fn(v), ms)
  }
}

export function SaveStatus({ state }: { state: SaveState }) {
  if (state.status === 'idle') return null
  if (state.status === 'error') {
    return <span className="app-saved" role="alert" style={{ color: 'var(--danger-text)' }}><WarningCircle size={14} aria-hidden />{state.message}</span>
  }
  return <span className="app-saved" role="status">{state.status === 'saved' ? <Check size={14} aria-hidden /> : null}{state.message}</span>
}

let seq = 0
const useId = () => useRef(`f${++seq}`).current

export function Field({ label, help, optional, children, wide }: { label: string; help?: string; optional?: boolean; children: (id: string, describedBy?: string) => ReactNode; wide?: boolean }) {
  const id = useId()
  const helpId = help ? `${id}-help` : undefined
  return (
    <div className={`ui-field${wide ? ' app-form__wide' : ''}`}>
      <label className="ui-field__label" htmlFor={id}>{label}{optional ? <span className="ui-field__opt"> (선택)</span> : null}</label>
      {children(id, helpId)}
      {help ? <div className="ui-field__help" id={helpId}>{help}</div> : null}
    </div>
  )
}

export function TextInput({ label, value, onChange, help, optional, type = 'text', placeholder, wide }: { label: string; value: string; onChange: (v: string) => void; help?: string; optional?: boolean; type?: string; placeholder?: string; wide?: boolean }) {
  return (
    <Field label={label} help={help} optional={optional} wide={wide}>
      {(id, d) => <input className="ui-input" id={id} type={type} value={value} placeholder={placeholder} aria-describedby={d} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

export function NumberInput({ label, value, onChange, help, unit }: { label: string; value: number | null; onChange: (v: number | null) => void; help?: string; min?: number; max?: number; unit?: string }) {
  return (
    <Field label={unit ? `${label}(${unit})` : label} help={help}>
      {(id, d) => <NumberField id={id} describedBy={d} value={value} onChange={onChange} />}
    </Field>
  )
}

// 숫자 칸. type="number"는 「0」 뒤에 쳐도 「06」으로 남아서, 글자 칸에 숫자만 받고 앞의 0을 걷어 낸다.
// 비우는 중에는 빈칸을 그대로 두고, 밖에서 값이 바뀌었을 때만 칸을 다시 맞춘다
export function NumberField({ value, onChange, id, describedBy, label, style }: { value: number | null; onChange: (v: number | null) => void; id?: string; describedBy?: string; label?: string; style?: CSSProperties }) {
  const [text, setText] = useState(value == null ? '' : String(value))
  const sent = useRef<number | null>(value)
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value
      setText(value == null ? '' : String(value))
    }
  }, [value])
  return (
    <input className="ui-input" id={id} type="text" inputMode="numeric" autoComplete="off" aria-label={label} aria-describedby={describedBy} style={style} value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
        const n = t === '' ? null : Number(t)
        setText(t)
        sent.current = n
        onChange(n)
      }} />
  )
}

export function TextArea({ label, value, onChange, help, optional, rows = 3, wide = true, placeholder }: { label: string; value: string; onChange: (v: string) => void; help?: string; optional?: boolean; rows?: number; wide?: boolean; placeholder?: string }) {
  return (
    <Field label={label} help={help} optional={optional} wide={wide}>
      {(id, d) => <textarea className="ui-input app-note" id={id} rows={rows} value={value} placeholder={placeholder} aria-describedby={d} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  )
}

export function Select<T extends string>({ label, value, options, onChange, help }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; help?: string }) {
  return (
    <Field label={label} help={help}>
      {(id, d) => (
        <div className="ui-select-wrap">
          <select className="ui-select" id={id} value={value} aria-describedby={d} onChange={(e) => onChange(e.target.value as T)}>
            {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      )}
    </Field>
  )
}

// 쉼표로 나눠 적는 목록 칸(기술, 지역 등)
export function ListInput({ label, value, onChange, help, optional, wide }: { label: string; value: string[]; onChange: (v: string[]) => void; help?: string; optional?: boolean; wide?: boolean }) {
  const [text, setText] = useState(value.join(', '))
  return (
    <Field label={label} help={help ?? '쉼표로 나눠 적습니다'} optional={optional} wide={wide}>
      {(id, d) => (
        <input className="ui-input" id={id} value={text} aria-describedby={d}
          onChange={(e) => {
            setText(e.target.value)
            onChange(e.target.value.split(',').map((x) => x.trim()).filter(Boolean))
          }} />
      )}
    </Field>
  )
}

// 한 줄에 하나씩 적는 목록(성과, 회고)
export function LinesInput({ label, value, onChange, help, optional }: { label: string; value: string[]; onChange: (v: string[]) => void; help?: string; optional?: boolean }) {
  const [text, setText] = useState(value.join('\n'))
  return (
    <TextArea label={label} help={help ?? '한 줄에 하나씩 적습니다'} optional={optional} value={text}
      onChange={(v) => {
        setText(v)
        onChange(v.split('\n').map((x) => x.trim()).filter(Boolean))
      }} />
  )
}

export function Segmented<T extends string>({ label, value, options, onChange, size }: { label: string; value: T; options: [T, string, ReactNode?][]; onChange: (v: T) => void; size?: 'sm' }) {
  const name = useId()
  return (
    <div className={`ui-segmented${size ? ` ui-segmented--${size}` : ''}`} role="radiogroup" aria-label={label}>
      {options.map(([v, text, icon]) => (
        <label className="ui-segmented__item" key={v}>
          <input className="ui-segmented__input" type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
          {icon}
          <span>{text}</span>
        </label>
      ))}
    </div>
  )
}

export function Check2({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ui-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-check__box"><svg className="ui-check__tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><polyline points="20 6 9 17 4 12" /></svg></span>
      <span>{label}</span>
    </label>
  )
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ui-switch">
      <input type="checkbox" role="switch" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span className="ui-switch__track" />
    </label>
  )
}
