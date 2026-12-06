// 왼쪽 메뉴 아래: 지금 판과, 새 판이 있으면 받기 버튼.
// 새 판 확인은 서버가 하루에 한 번 한다. 화면은 그 결과를 한 시간마다 다시 읽기만 한다
import { useEffect, useState } from 'react'
import { ArrowCircleUp } from '@phosphor-icons/react'
import { api, ApiError, type UpdateInfo } from '../lib/api.ts'

export function UpdateBox() {
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [state, setState] = useState<'idle' | 'applying' | 'failed'>('idle')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const load = () => void api.update().then(setInfo).catch(() => {})
    load()
    const t = setInterval(load, 60 * 60 * 1000)
    return () => clearInterval(t)
  }, [])

  if (!info) return null
  const available = info.behind > 0 && info.latest !== null

  const apply = () => {
    setState('applying')
    setMessage(null)
    // 서버가 꺼졌다 새 판으로 켜지면 화면이 스스로 새로고침한다
    api.applyUpdate().catch((e: unknown) => {
      setState('failed')
      setMessage(e instanceof ApiError ? e.message : '받지 못했습니다')
    })
  }

  return (
    <div className="app-version">
      {available ? (
        <div className="app-version__new">
          {state === 'applying' ? (
            <span className="app-version__status" role="status"><span className="ui-spinner" aria-hidden />v{info.latest} 받는 중입니다</span>
          ) : info.canApply ? (
            <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={apply}><ArrowCircleUp size={16} aria-hidden />새 판 v{info.latest} 받기</button>
          ) : (
            <span className="app-version__status">새 판 v{info.latest}: {info.blocker}</span>
          )}
          {message ? <span className="app-version__error" role="alert">{message}</span> : null}
        </div>
      ) : null}
      <span className="app-version__current" title={info.checkedAt ? `${new Date(info.checkedAt).toLocaleString('ko-KR')}에 확인` : undefined}>v{info.current}</span>
    </div>
  )
}
