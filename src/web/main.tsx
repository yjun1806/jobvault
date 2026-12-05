import '@fontsource/ibm-plex-sans-kr/400.css'
import '@fontsource/ibm-plex-sans-kr/500.css'
import '@fontsource/ibm-plex-sans-kr/600.css'
import '@fontsource/ibm-plex-sans-kr/700.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import './styles/ui.css'
import './styles/app.css'

import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { WarningCircle, Hammer } from '@phosphor-icons/react'
import { useVault, isFresh } from './lib/store.ts'
import { useRoute } from './lib/router.ts'
import { Shell } from './components/Shell.tsx'
import { Empty } from './components/ui.tsx'
import { Today } from './pages/Today.tsx'
import { Jobs } from './pages/Jobs.tsx'
import { Applications } from './pages/Applications.tsx'
import { Companies } from './pages/Companies.tsx'
import { ApplicationDetail } from './pages/ApplicationDetail.tsx'
import { Profile } from './pages/Profile.tsx'
import { Sources } from './pages/Sources.tsx'
import { Onboarding } from './pages/Onboarding.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { RunProvider, RunPanel, useRunAgent } from './components/Run.tsx'

// 지도는 무거워서 열 때만 불러온다
// 화면을 다시 빌드하면 예전 창이 찾는 지도 화면 파일이 없어진다. 그때는 새 코드를 받도록 한 번 새로고침한다
const MapPage = lazy(() => import('./pages/MapPage.tsx').then((m) => ({ default: m.MapPage })).catch((e: unknown) => {
  reloadOnceForNewBuild()
  throw e
}))

function reloadOnceForNewBuild() {
  const key = 'jobvault:reloaded-for-build'
  const last = Number(sessionStorage.getItem(key) ?? 0)
  if (Date.now() - last < 30_000) return // 방금 새로고침했는데도 안 되면 되풀이하지 않는다
  sessionStorage.setItem(key, String(Date.now()))
  window.location.reload()
}
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault()
  reloadOnceForNewBuild()
})

const TITLES: Record<string, string> = {
  today: '오늘', jobs: '공고', applications: '지원', companies: '회사', map: '지도', sources: '조사 소스', profile: '찾는 조건',
}

function App() {
  const store = useVault()
  const route = useRoute()
  const [, tick] = useState(0)
  const [inSetup, setInSetup] = useState(false)
  // 「방금」 강조가 시간이 지나면 풀리도록 가끔 다시 그린다
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 5000)
    return () => clearInterval(t)
  }, [])

  // 테마: 설정이 있으면 따르고, 없으면 시스템 설정
  const theme = store.state?.singles.settings?.theme ?? 'system'
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const page = TITLES[route.page] ? route.page : 'today'
  const fresh = (key: string) => isFresh(store, key)

  let body: React.ReactNode
  if (store.error) body = <Empty icon={WarningCircle} title="데이터를 불러오지 못했습니다" text={store.error} />
  else if (!store.state) body = <div className="ui-skeleton" style={{ height: 240 }} aria-busy="true" />
  else if (page === 'today') body = <Today state={store.state} changes={store.changes} />
  else if (page === 'jobs') body = <Jobs state={store.state} selectedId={route.id} fresh={fresh} />
  else if (page === 'applications' && route.id) body = <ApplicationDetail state={store.state} id={route.id} />
  else if (page === 'applications') body = <Applications state={store.state} fresh={fresh} />
  else if (page === 'companies') body = <Companies state={store.state} selectedId={route.id} />
  else if (page === 'profile') body = <Profile state={store.state} />
  else if (page === 'map') body = <Suspense fallback={<div className="ui-skeleton" style={{ height: 480 }} aria-busy="true" />}><MapPage state={store.state} /></Suspense>
  else if (page === 'sources') body = <SourcesWithRun state={store.state} />
  else body = <Empty icon={Hammer} title={`${TITLES[page]} 화면은 다음 단계에서 열립니다`} />

  // 처음이면(나와 찾는 조건이 없으면) 처음 설정부터. 한번 시작하면 「시작하기」를 누를 때까지 유지한다
  const needsSetup = Boolean(store.state && (!store.state.singles.me || !store.state.singles.preferences))
  if (needsSetup && !inSetup) setInSetup(true)
  if (store.state && (inSetup || route.page === 'setup')) {
    return <Onboarding state={store.state} onDone={() => { setInSetup(false); window.location.hash = '#/sources' }} />
  }

  return (
    <RunProvider state={store.state}>
      <Shell page={page} title={TITLES[page]} state={store.state} live={store.live}>
        {store.state ? <RunPanel state={store.state} /> : null}
        <ErrorBoundary key={page}>{body}</ErrorBoundary>
      </Shell>
    </RunProvider>
  )
}

function SourcesWithRun({ state }: { state: NonNullable<ReturnType<typeof useVault>['state']> }) {
  const run = useRunAgent()
  return <Sources state={state} onRun={(task) => run({ task })} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
