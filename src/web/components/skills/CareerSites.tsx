// 회사 채용 사이트 목록과 더하기. 조사 설정과 처음 설정이 함께 쓴다
import { useState } from 'react'
import { Trash, Plus, ArrowSquareOut, ArrowClockwise, Check } from '@phosphor-icons/react'
import type { VaultState } from '../../lib/types.ts'
import { api } from '../../lib/api.ts'
import { Badge } from '../ui.tsx'
import { useSave, SaveStatus, Switch } from '../forms.tsx'

// 회사 채용 사이트를 읽는 소스 스킬 이름
export const CAREER_SKILL = 'source-career-pages'

// 회사 채용 사이트: 입력 하나(회사 이름 또는 채용 페이지 주소)로 더한다. 주소면 바로 열린 공고 수를 확인한다
export function CareerSites({ state }: { state: VaultState }) {
  const list = state.singles.watchlist?.companies ?? []
  const masterOn = state.singles.sources?.skills[CAREER_SKILL]?.enabled ?? false
  const [input, setInput] = useState('')
  const [checking, setChecking] = useState<string[]>([])
  const save = useSave()
  const add = () => void save.run(async () => {
    const r = await api.addCareer(input)
    if (/^https?:/i.test(input.trim())) setChecking((c) => [...c, r.name])
    setInput('')
  }, '더했습니다')
  return (
    <div className="app-careers">
      {!masterOn && list.length > 0 ? <p className="app-muted">위 스위치가 꺼져 있어서 새 공고 찾기에서 이 목록을 읽지 않습니다.</p> : null}
      {list.length > 0 ? (
        <ul className="app-careers__list">
          {list.map((c) => {
            const isChecking = checking.includes(c.name) && c.openCount === null && c.checkError === null
            return (
              <li className="app-careers__row" key={c.name} data-off={c.enabled ? undefined : 'true'}>
                <div className="app-careers__what">
                  <span className="app-careers__name">{c.name}</span>
                  {c.careersUrl ? <a className="app-careers__url" href={c.careersUrl} target="_blank" rel="noreferrer noopener">{c.careersUrl.replace(/^https?:\/\//, '')}</a>
                    : c.suggestedUrl ? <span className="app-careers__url">찾은 주소: {c.suggestedUrl.replace(/^https?:\/\//, '')}</span>
                    : <span className="app-careers__url">주소는 다음 새 공고 찾기 때 에이전트가 찾습니다</span>}
                </div>
                <div className="app-careers__state">
                  {c.suggestedUrl && !c.careersUrl ? (
                    <>
                      <Badge tone="warning">주소 확인 필요</Badge>
                      <a className="ui-btn ui-btn--ghost ui-btn--sm" href={c.suggestedUrl} target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={14} aria-hidden />열어 보기</a>
                      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => void save.run(() => api.confirmCareer(c.name), '이 주소를 씁니다')}><Check size={14} aria-hidden />이 주소 쓰기</button>
                    </>
                  ) : isChecking ? <span className="app-saved"><span className="ui-spinner" aria-hidden />열린 공고 확인 중</span>
                    : c.checkError ? (
                      <>
                        <Badge tone="warning">읽지 못함</Badge>
                        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" title={c.checkError} onClick={() => { setChecking((x) => [...x, c.name]); void save.run(() => api.checkCareer(c.name)) }}><ArrowClockwise size={14} aria-hidden />다시 확인</button>
                      </>
                    ) : c.openCount !== null ? <span className="app-saved">열린 공고 {c.openCount}건</span> : null}
                </div>
                <Switch label={`${c.name} 켜기`} checked={c.enabled} onChange={(v) => void save.run(() => api.setCareerEnabled(c.name, v))} />
                <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`${c.name} 빼기`} onClick={() => void save.run(() => api.removeWatch(c.name), '뺐습니다')}><Trash size={16} /></button>
              </li>
            )
          })}
        </ul>
      ) : null}
      <form className="app-careers__add" onSubmit={(e) => { e.preventDefault(); if (input.trim()) add() }}>
        <input className="ui-input" aria-label="회사 이름 또는 채용 페이지 주소" placeholder="회사 이름 또는 채용 페이지 주소(예: https://boards.greenhouse.io/회사)" value={input} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="ui-btn ui-btn--secondary" disabled={!input.trim()}><Plus size={16} aria-hidden />더하기</button>
      </form>
      <SaveStatus state={save.state} />
    </div>
  )
}
