// 바깥 틀: 왼쪽 메뉴, 위 막대, 연결 표시, 검사 알림
import type { ReactNode } from 'react'
import { House, MagnifyingGlass, Kanban, Buildings, LockSimple, MapPin, Compass, UserCircle, WarningCircle } from '@phosphor-icons/react'
import type { Icon } from '@phosphor-icons/react'
import { href } from '../lib/router.ts'
import type { VaultState } from '../lib/types.ts'

type NavItem = { page: string; label: string; icon: Icon; count?: number; group: 1 | 2 }

export function Shell({ page, title, state, live, children }: { page: string; title: ReactNode; state: VaultState | null; live: boolean; children: ReactNode }) {
  const newJobs = state ? Object.values(state.jobs).filter((j) => j.mergedInto === null && j.triage === 'new').length : 0
  const nav: NavItem[] = [
    { page: 'today', label: '오늘', icon: House, group: 1 },
    { page: 'jobs', label: '공고', icon: MagnifyingGlass, count: newJobs, group: 1 },
    { page: 'applications', label: '지원', icon: Kanban, group: 1 },
    { page: 'companies', label: '회사', icon: Buildings, group: 1 },
    { page: 'map', label: '지도', icon: MapPin, group: 1 },
    { page: 'sources', label: '조사 소스', icon: Compass, group: 2 },
    { page: 'profile', label: '내 프로필', icon: UserCircle, group: 2 },
  ]
  const errors = state?.issues.filter((i) => i.level === 'error') ?? []
  const badFiles = new Set(errors.map((i) => i.file)).size

  const list = (group: 1 | 2) => (
    <ul className="ui-sidebar__list">
      {nav.filter((n) => n.group === group).map((n) => {
        const current = n.page === page
        return (
          <li key={n.page}>
            <a className="ui-sidebar__item" href={href(n.page)} aria-current={current ? 'page' : undefined}>
              <n.icon size={20} weight={current ? 'fill' : 'regular'} aria-hidden />
              <span className="ui-sidebar__label">{n.label}</span>
              {n.count ? <span className="ui-badge ui-badge--count">{n.count}</span> : null}
            </a>
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className="app">
      <aside className="app-side">
        <nav className="ui-sidebar" aria-label="주 메뉴">
          <div className="app-brand">
            <span className="app-brand__mark"><LockSimple size={16} weight="bold" aria-hidden /></span>
            <div>
              <div className="app-brand__name">jobvault</div>
              <div className="app-brand__where">{state ? shortPath(state.root) : ''}</div>
            </div>
          </div>
          <div className="ui-sidebar__group">{list(1)}</div>
          <div className="ui-sidebar__group">{list(2)}</div>
        </nav>
      </aside>
      <div className="app-body">
        <header className="app-top">
          <h1 className="app-top__title">{title}</h1>
          <div className="app-top__spacer" />
          <span className={`app-live${live ? '' : ' app-live--off'}`} role="status">
            <span className="app-live__dot" aria-hidden />
            {live ? 'data 폴더를 보고 있습니다' : '서버와 연결이 끊겼습니다. 다시 붙는 중입니다'}
          </span>
        </header>
        {errors.length > 0 ? (
          <div style={{ padding: 'var(--space-16) var(--space-32) 0' }}>
            <div className="ui-alert ui-alert--danger" role="alert">
              <WarningCircle size={20} aria-hidden />
              <div className="ui-alert__body">
                <div className="ui-alert__title">규격에 맞지 않는 파일이 {badFiles}개 있습니다(오류 {errors.length}개). 이 파일들의 바뀐 내용은 화면에 반영하지 않았습니다.</div>
                <ul className="app-issues">
                  {errors.slice(0, 5).map((i, n) => <li key={n}><code>{i.file}</code>{i.path ? ` ${i.path}` : ''}: {i.message}</li>)}
                </ul>
                {errors.length > 5 ? <div className="ui-alert__text">나머지는 pnpm check 로 볼 수 있습니다.</div> : null}
              </div>
            </div>
          </div>
        ) : null}
        <main className="app-main" id="main">{children}</main>
      </div>
    </div>
  )
}

function shortPath(p: string): string {
  const parts = p.split('/')
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : p
}
