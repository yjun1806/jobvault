// 지도: 출발지에서 회사까지 출퇴근 시간. 지도는 OpenFreeMap(무료, 키 없음), 시간은 commute 스킬이 네이버 지도에서 읽어 온 값
import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// 지도 라이브러리의 작업자(worker)를 빌드에 묶고 그 주소를 알려 준다
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

maplibregl.setWorkerUrl(workerUrl)
import { MapPin } from '@phosphor-icons/react'
import type { Company, VaultState } from '../lib/types.ts'
import { Badge, Empty } from '../components/ui.tsx'
import { href } from '../lib/router.ts'
import { Segmented } from '../components/forms.tsx'
import { useRunAgent } from '../components/Run.tsx'

const STYLE = 'https://tiles.openfreemap.org/styles/liberty'

type Pin = { c: Company; lat: number; lng: number; minutes: number | null; status: string | null }

export function MapPage({ state }: { state: VaultState }) {
  const prefs = state.singles.preferences
  const limit = prefs?.commute.maxMinutes ?? 70
  const from = prefs?.commute.fromCoords ?? null
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [selected, setSelected] = useState<string | null>(null)
  const run = useRunAgent()

  const pins = useMemo<Pin[]>(() => {
    const interestedCompanies = new Set([
      ...Object.values(state.jobs).filter((j) => j.mergedInto === null && j.triage === 'interested').map((j) => j.companyId),
      ...Object.values(state.applications).filter((a) => a.stage !== 'closed').map((a) => a.companyId),
    ])
    const appStage = (id: string) => Object.values(state.applications).find((a) => a.companyId === id && a.stage !== 'closed')?.stage ?? null
    return Object.values(state.companies)
      .filter((c) => c.address.coords)
      .filter((c) => scope === 'all' || interestedCompanies.has(c.id))
      .map((c) => ({ c, lat: c.address.coords!.lat, lng: c.address.coords!.lng, minutes: c.commute?.minutes ?? null, status: appStage(c.id) }))
      .sort((a, b) => (a.minutes ?? 9999) - (b.minutes ?? 9999))
  }, [state.companies, state.jobs, state.applications, scope])

  const missing = Object.values(state.companies).filter((c) => !c.address.coords).length

  if (!prefs) return <Empty icon={MapPin} title="출발지가 아직 없습니다" text="찾는 조건 화면에서 출퇴근 출발지를 적어 주세요." />

  return (
    <>
      <div className="app-head">
        <div className="app-head__text">
          <h2 className="ui-heading ui-heading--1">출퇴근 시간</h2>
          <p>{prefs.commute.from}에서 출발, 한도 {limit}분. 시간은 네이버 지도 길찾기에서 읽은 값입니다.</p>
        </div>
        <Segmented label="보일 회사" value={scope} onChange={setScope} options={[['mine', '관심과 지원'], ['all', '모든 회사']]} />
        {missing > 0 ? <button type="button" className="ui-btn ui-btn--secondary" title="공고 업데이트가 주소는 있고 출퇴근 시간이 없는 회사를 잽니다" onClick={() => run({ task: 'update-jobs' })}>공고 업데이트로 {missing}곳 재기</button> : null}
      </div>
      <div className="app-cols" style={{ gap: 24 }}>
        <ol className="app-todo" style={{ flex: '1 1 320px', maxWidth: 380, alignSelf: 'flex-start' }} aria-label="가까운 순서">
          {pins.length === 0 ? <li className="app-todo__row"><span className="app-muted">지도에 찍을 회사가 없습니다. 회사 조사나 출퇴근 재기를 하면 좌표가 생깁니다.</span></li> : pins.map((p) => (
            <li className="app-todo__row" key={p.c.id} aria-current={selected === p.c.id ? 'true' : undefined} style={selected === p.c.id ? { background: 'var(--accent-soft)' } : undefined}>
              <button type="button" className="app-link" style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 12, flex: 1, alignItems: 'center' }} onClick={() => setSelected(p.c.id)}>
                <span style={{ font: '600 18px/24px var(--font-display)', minWidth: 52, color: p.minutes !== null && p.minutes > limit ? 'var(--warning-text)' : 'var(--text)' }}>{p.minutes ?? '—'}<small style={{ font: '500 11px/16px var(--font-sans)', color: 'var(--text-3)' }}>분</small></span>
                <span className="app-todo__what"><span className="app-todo__title">{p.c.name}</span><span className="app-todo__meta">{p.c.commute?.route ?? p.c.address.text}</span></span>
              </button>
              {p.minutes !== null && p.minutes > limit ? <Badge tone="warning">한도 넘음</Badge> : p.status ? <Badge tone="info">지원 중</Badge> : null}
            </li>
          ))}
        </ol>
        <div style={{ flex: '999 1 520px', minWidth: 0 }}>
          <MapView pins={pins} from={from} limit={limit} selected={selected} onSelect={setSelected} fromLabel={prefs.commute.from} />
        </div>
      </div>
    </>
  )
}

function MapView({ pins, from, limit, selected, onSelect, fromLabel }: { pins: Pin[]; from: { lat: number; lng: number } | null; limit: number; selected: string | null; onSelect: (id: string) => void; fromLabel: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const markers = useRef<maplibregl.Marker[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!box.current) return
    const m = new maplibregl.Map({ container: box.current, style: STYLE, center: from ? [from.lng, from.lat] : [126.978, 37.5665], zoom: 10.5, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('error', (e: { error?: { message?: string } }) => { if (String(e.error?.message ?? '').includes('Failed to fetch')) setFailed(true) })
    map.current = m
    // 처음 그릴 때 틀 크기가 덜 정해져 있으면 지도가 일부만 그려진다. 틀이 바뀔 때마다 다시 맞춘다
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(box.current)
    return () => { ro.disconnect(); m.remove(); map.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const mk of markers.current) mk.remove()
    markers.current = []
    const bounds = new maplibregl.LngLatBounds()
    if (from) {
      const el = document.createElement('div')
      el.className = 'app-map-home'
      el.title = `출발지: ${fromLabel}`
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat([from.lng, from.lat]).addTo(m))
      bounds.extend([from.lng, from.lat])
    }
    for (const p of pins) {
      const el = document.createElement('button')
      el.type = 'button'
      el.className = `app-map-pin${p.minutes !== null && p.minutes > limit ? ' app-map-pin--far' : ''}${selected === p.c.id ? ' app-map-pin--sel' : ''}`
      el.textContent = `${p.c.name} ${p.minutes !== null ? `${p.minutes}분` : ''}`
      el.addEventListener('click', () => onSelect(p.c.id))
      const naver = from ? `https://map.naver.com/p/directions/${from.lng},${from.lat},${encodeURIComponent(fromLabel)},,/${p.lng},${p.lat},${encodeURIComponent(p.c.name)},,/-/transit` : null
      const pop = document.createElement('div')
      const title = document.createElement('strong')
      title.textContent = `${p.c.name}${p.minutes !== null ? ` ${p.minutes}분` : ''}`
      const route = document.createElement('div')
      route.textContent = p.c.commute?.route ?? (p.c.address.text ?? '')
      const links = document.createElement('div')
      const a1 = document.createElement('a')
      a1.href = href('companies', p.c.id)
      a1.textContent = '회사 조사 보기'
      links.append(a1)
      if (naver) {
        const a2 = document.createElement('a')
        a2.href = naver
        a2.target = '_blank'
        a2.rel = 'noreferrer noopener'
        a2.textContent = '네이버 지도에서 길찾기 ↗'
        links.append(' ', a2)
      }
      pop.append(title, route, links)
      pop.className = 'app-map-pop'
      const mk = new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new maplibregl.Popup({ offset: 16, closeButton: false }).setDOMContent(pop)).addTo(m)
      if (selected === p.c.id) mk.togglePopup()
      markers.current.push(mk)
      bounds.extend([p.lng, p.lat])
    }
    if (!bounds.isEmpty()) m.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 })
  }, [pins, from, limit, selected, onSelect, fromLabel])

  return (
    <div style={{ position: 'relative' }}>
      <div ref={box} className="app-map" role="region" aria-label="회사 위치 지도" />
      {failed ? <div className="ui-alert ui-alert--warning" style={{ position: 'absolute', left: 12, right: 12, top: 12 }}><div className="ui-alert__body"><div className="ui-alert__text">지도 타일을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요. 왼쪽 목록은 그대로 쓸 수 있습니다.</div></div></div> : null}
    </div>
  )
}
