// 사이트 전체를 덮는 오른쪽 서랍. 공고 상세와 회사 상세가 쓴다.
// 주소(#/jobs/J-0001)가 서랍을 연다. 바깥을 누르거나 Esc를 누르면 목록 주소로 돌아간다
import { useEffect, useRef, type ReactNode } from 'react'

export function Drawer({ closeHref, labelledBy, focusKey, children }: { closeHref: string; labelledBy: string; focusKey: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  const close = () => { window.location.hash = closeHref }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') window.location.hash = closeHref }
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = prev }
  }, [closeHref])
  useEffect(() => { box.current?.focus(); box.current?.querySelector('.ui-drawer__body')?.scrollTo(0, 0) }, [focusKey])
  return (
    <div className="ui-overlay ui-overlay--drawer" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <section className="ui-drawer app-drawer" role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1} ref={box}>
        {children}
      </section>
    </div>
  )
}

// 서랍 본문의 한 구역: 작은 제목과 내용
export function DSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="app-dsec">
      <div className="app-dsec__head"><h4 className="app-dsec__title">{title}</h4>{aside}</div>
      {children}
    </section>
  )
}
