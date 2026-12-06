// 바깥 틀: 왼쪽 메뉴, 위 막대, 연결 표시, 검사 알림
import type { ReactNode } from 'react'
import { House, MagnifyingGlass, Kanban, Buildings, GearSix, Sliders, FileText, WarningCircle, ArrowsClockwise } from '@phosphor-icons/react'
import { useRunAgent } from './Run.tsx'
import type { Icon } from '@phosphor-icons/react'
import { href } from '../lib/router.ts'
import brandMark from '../favicon.svg'
import type { VaultState } from '../lib/types.ts'
import { pendingHeal, useHealOverrides } from '../lib/heal.ts'
import { isNew } from '../../shared/jobState.ts'
import { UpdateBox } from './UpdateBox.tsx'

// count: 새로 볼 것(강조 배지). total: 들어 있는 수(옅은 숫자)
type NavItem = { page: string; label: string; icon: Icon; count?: number; total?: number; group: 1 | 2 }

export function Shell({ page, title, state, live, dock, children }: { page: string; title: ReactNode; state: VaultState | null; live: boolean; dock?: ReactNode; children: ReactNode }) {
  const newJobs = state ? Object.values(state.jobs).filter((j) => j.mergedInto === null && isNew(j)).length : 0
  const healPending = pendingHeal(useHealOverrides())
  const apps = state ? Object.keys(state.applications).length : 0
  const resumes = state ? Object.keys(state.resumes).length : 0
  const companies = state ? Object.keys(state.companies).length : 0
  const nav: NavItem[] = [
    { page: 'today', label: '오늘', icon: House, group: 1 },
    { page: 'jobs', label: '공고', icon: MagnifyingGlass, count: newJobs, group: 1 },
    { page: 'applications', label: '지원', icon: Kanban, total: apps, group: 1 },
    { page: 'resumes', label: '이력서', icon: FileText, total: resumes, group: 1 },
    { page: 'companies', label: '회사', icon: Buildings, total: companies, group: 1 },
    { page: 'sources', label: '조사 설정', icon: GearSix, count: healPending, group: 2 },
    { page: 'profile', label: '찾는 조건', icon: Sliders, group: 2 },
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
              {n.count ? <span className="ui-badge ui-badge--count">{n.count}</span> : n.total ? <span className="ui-sidebar__count">{n.total}</span> : null}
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
            <img className="app-brand__mark" src={brandMark} width={28} height={28} alt="" />
            <div>
              <div className="app-brand__name">구직관리</div>
            </div>
          </div>
          <div className="ui-sidebar__group">{list(1)}</div>
          <div className="ui-sidebar__group">{list(2)}</div>
          <UpdateBox />
        </nav>
      </aside>
      <div className="app-body">
        <header className="app-top">
          <h1 className="app-top__title">{title}</h1>
          <span className={`app-live${live ? '' : ' app-live--off'}`} role="status" title={live ? 'data 폴더를 보고 있습니다. 파일이 바뀌면 바로 반영합니다' : '서버와 연결이 끊겼습니다. 다시 붙는 중입니다'}>
            <span className="app-live__dot" aria-hidden />
            {live ? '연결됨' : '다시 붙는 중'}
          </span>
          <div className="app-top__spacer" />
          <ResearchButtons />
        </header>
        {errors.length > 0 ? (
          <div style={{ padding: 'var(--space-16) var(--app-gutter) 0' }}>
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
        {dock}
      </div>
    </div>
  )
}

// 이 사이트의 조사는 두 가지다. 모든 화면에서 같은 자리에 둔다
function ResearchButtons() {
  const run = useRunAgent()
  return (
    <div className="app-top__actions">
      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => run({ task: 'update-jobs' })}><ArrowsClockwise size={16} aria-hidden />공고 업데이트</button>
      <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => run({ task: 'find-jobs' })}><MagnifyingGlass size={16} aria-hidden />새 공고 찾기</button>
    </div>
  )
}
