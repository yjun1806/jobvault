// 출퇴근 경로: 지도(집, 타고 내리는 역, 회사 핀과 구간 선)와 구간별 길 안내.
// 경로는 commute 스킬이 네이버 지도 길찾기의 「최적」 경로에서 읽은 것. 지도 바탕은 OpenFreeMap(무료, 키 없음)
// 지도 라이브러리가 커서 이 파일은 서랍을 열 때만 따로 불러온다(CommuteLazy.tsx)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { PersonSimpleWalk, ArrowSquareOut, House, Buildings } from '@phosphor-icons/react'
import type { Company } from '../lib/types.ts'
import { routeText } from '../lib/access.ts'

maplibregl.setWorkerUrl(workerUrl)
const STYLE = 'https://tiles.openfreemap.org/styles/liberty'

type Commute = NonNullable<Company['commute']>
type Leg = Commute['legs'][number]
type LngLat = { lat: number; lng: number }
type Feature = { type: 'Feature'; properties: { color: string; dashed: boolean }; geometry: { type: 'LineString'; coordinates: number[][] } }

// 노선 고유색(수도권 노선도 색). 모르는 노선과 버스는 기본색
const LINE_COLOR: [RegExp, string][] = [
  [/^1호선/, '#0052A4'], [/^2호선/, '#00A84D'], [/^3호선/, '#EF7C1C'], [/^4호선/, '#00A5DE'], [/^5호선/, '#996CAC'],
  [/^6호선/, '#CD7C2F'], [/^7호선/, '#747F00'], [/^8호선/, '#E6186C'], [/^9호선/, '#BDB092'], [/신분당/, '#D4003B'],
  [/수인|분당/, '#F5A200'], [/경의|중앙/, '#77C4A3'], [/공항/, '#0090D2'], [/경춘/, '#0C8E72'], [/우이/, '#B0CE18'],
  [/신림/, '#6789CA'], [/GTX/, '#9A6292'], [/경강/, '#003DA5'], [/서해/, '#81A914'], [/김포/, '#A17800'],
]
export function lineColor(leg: Leg): string {
  if (leg.mode === 'walk') return '#8a8f98'
  if (leg.mode === 'bus') return '#3D5BAB'
  return LINE_COLOR.find(([re]) => re.test(leg.line ?? ''))?.[1] ?? '#55606e'
}
const lineName = (line: string | null) => (line === '공항' ? '공항철도' : line === '신분당' || line === '수인분당' || line === '경의중앙' ? `${line}선` : line)
const legName = (l: Leg) => (l.mode === 'walk' ? '도보' : l.mode === 'bus' ? `${l.line ?? ''}번 버스` : lineName(l.line) ?? '열차')

export default function CommuteRoute({ commute: raw, home, to, toLabel, action }: { commute: Commute; home: LngLat | null; to: LngLat | null; toLabel?: string | null; action?: ReactNode }) {
  // 0분 걷기(같은 역 안에서 갈아타기)는 보이지 않는다
  const commute = { ...raw, legs: raw.legs.filter((l) => !(l.mode === 'walk' && l.minutes === 0)) }
  return (
    <div className="app-commute">
      <div className="app-commute__head">
        <span className="app-commute__basis">{commute.from}에서 {commute.mode === 'car' ? '자동차' : '대중교통'}으로 {commute.minutes}분, {commute.basis || '잰 때 기준'}</span>
        <span className="app-commute__links">
          {action}
          {commute.url ? <a href={commute.url} target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={14} aria-hidden />네이버 지도 길찾기</a> : null}
          {toLabel ? <a href={`https://map.kakao.com/?sName=${encodeURIComponent(commute.from)}&eName=${encodeURIComponent(toLabel)}`} target="_blank" rel="noreferrer noopener"><ArrowSquareOut size={14} aria-hidden />카카오맵 길찾기</a> : null}
        </span>
      </div>
      {commute.legs.length > 0 ? <LegBar legs={commute.legs} total={commute.minutes} /> : <p className="app-dnote">{routeText(commute.route)}</p>}
      <div className={`app-commute__body${commute.legs.length > 0 ? '' : ' app-commute__body--map'}`}>
        <RouteMap legs={commute.legs} home={home} to={to} fromLabel={commute.from} />
        {commute.legs.length > 0 ? <Steps legs={commute.legs} from={commute.from} /> : null}
      </div>
    </div>
  )
}

// 구간 비율 막대: 탈 것마다 노선색, 걷기는 회색
function LegBar({ legs, total }: { legs: Leg[]; total: number }) {
  const sum = legs.reduce((n, l) => n + l.minutes, 0) || total || 1
  return (
    <div className="app-legbar" role="img" aria-label={legs.map((l) => `${legName(l)} ${l.minutes}분`).join(', ')}>
      {legs.map((l, i) => (
        <span key={i} className={`app-legbar__seg${l.mode === 'walk' ? ' app-legbar__seg--walk' : ''}`} style={{ flexGrow: Math.max(l.minutes, 1) / sum, ['--_c' as string]: lineColor(l) }}>
          {l.mode === 'walk' ? <PersonSimpleWalk size={12} aria-hidden /> : <span>{l.mode === 'bus' ? l.line : lineName(l.line)}</span>}
          <b>{l.minutes}분</b>
        </span>
      ))}
    </div>
  )
}

// 길 안내: 「영종역에서 공항철도 승차」, 「홍대입구역 하차, 2호선 환승」, 「을지로입구역 하차(5번 출구)」, 「도보 6분(416m)」
function meters(path: [number, number][] | undefined): number | null {
  if (!path || path.length < 2) return null
  let m = 0
  for (let i = 1; i < path.length; i++) {
    const [x1, y1] = path[i - 1]!, [x2, y2] = path[i]!
    const kx = 111320 * Math.cos((y1 * Math.PI) / 180)
    m += Math.hypot((x2 - x1) * kx, (y2 - y1) * 110540)
  }
  return Math.round(m / 10) * 10
}
type Row = { color: string | null; kind: 'start' | 'ride' | 'stop' | 'walk' | 'end'; title: string; sub?: string }
function Steps({ legs, from }: { legs: Leg[]; from: string }) {
  const rides = legs.filter((l) => l.mode !== 'walk')
  const rows: Row[] = [{ color: null, kind: 'start', title: `${from}에서 출발` }]
  let transferWalk: number | null = null // 갈아타는 역에서 걷는 시간(환승 줄에 붙인다)
  legs.forEach((l, i) => {
    if (l.mode === 'walk') {
      const last = rows.at(-1)
      if (last?.kind === 'ride' && last.title.endsWith('환승')) { transferWalk = l.minutes; return }
      const m = meters(l.path)
      rows.push({ color: null, kind: 'walk', title: `도보 ${l.minutes}분${m ? `(${m}m)` : ''}` })
      return
    }
    const n = rides.indexOf(l)
    const prev = rides[n - 1]
    const transferHere = prev && prev.alight?.name && prev.alight.name === l.board?.name
    if (!transferHere) rows.push({ color: lineColor(l), kind: 'ride', title: `${l.board?.name ?? '타는 곳'}에서 ${legName(l)} 승차`, sub: `약 ${l.minutes}분` })
    else {
      const k = rows.length - 1
      rows[k] = { ...rows[k]!, sub: `${transferWalk ? `갈아타기 도보 ${transferWalk}분, ` : ''}이후 약 ${l.minutes}분` }
      transferWalk = null
    }
    const next = rides[n + 1]
    if (next && next.board?.name && next.board.name === l.alight?.name) {
      rows.push({ color: lineColor(next), kind: 'ride', title: `${l.alight.name} 하차, ${legName(next)} 환승` })
    } else {
      const exit = !next && l.exit ? l.exit.name.replace(/^.*?역\s*/, '') : null
      rows.push({ color: lineColor(l), kind: 'stop', title: `${l.alight?.name ?? '내리는 곳'} 하차${exit ? `(${exit})` : ''}` })
    }
  })
  rows.push({ color: null, kind: 'end', title: '회사 도착' })
  return (
    <ol className="app-steps2">
      {rows.map((r, i) => (
        <li key={i} className={`app-steps2__row app-steps2__row--${r.kind}`} style={r.color ? { ['--_c' as string]: r.color } : undefined}>
          <span className="app-steps2__dot" aria-hidden>{r.kind === 'start' ? <House size={11} weight="fill" /> : r.kind === 'end' ? <Buildings size={11} weight="fill" /> : r.kind === 'walk' ? <PersonSimpleWalk size={12} /> : null}</span>
          <span className="app-steps2__text"><span className="app-steps2__name">{r.title}</span>{r.sub ? <span className="app-steps2__meta">{r.sub}</span> : null}</span>
        </li>
      ))}
    </ol>
  )
}

function RouteMap({ legs, home, to, fromLabel }: { legs: Leg[]; home: LngLat | null; to: LngLat | null; fromLabel: string }) {
  const box = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const views = useRef<{ all: maplibregl.LngLatBounds | null; near: maplibregl.LngLatBounds | null }>({ all: null, near: null })
  const [view, setView] = useState<'all' | 'near'>('all')
  const [failed, setFailed] = useState(false)
  // 상태를 다시 받을 때마다 같은 내용의 새 객체가 오므로, 내용이 바뀔 때만 지도를 다시 만든다
  const key = JSON.stringify([legs, home, to, fromLabel])
  const latest = useRef({ legs, home, to, fromLabel })
  latest.current = { legs, home, to, fromLabel }
  useEffect(() => {
    if (!box.current) return
    const { legs, home, to, fromLabel } = latest.current
    const start = home ?? legs.find((l) => l.board?.coords)?.board?.coords ?? to
    if (!start) return
    const m = new maplibregl.Map({ container: box.current, style: STYLE, center: [start.lng, start.lat], zoom: 11, attributionControl: { compact: true }, cooperativeGestures: true })
    mapRef.current = m
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('error', (e: { error?: { message?: string } }) => { if (String(e.error?.message ?? '').includes('Failed to fetch')) setFailed(true) })
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(box.current)

    // 구간 선: 저장된 모양(path)이 있으면 그대로(지하철은 선로, 걷기는 걷는 길), 없으면 앞뒤 지점을 곧게 잇는다
    const pts: { at: LngLat; leg: Leg; name: string }[] = []
    const features: Feature[] = []
    const all = new maplibregl.LngLatBounds()
    const add = (p: LngLat) => all.extend([p.lng, p.lat])
    let prev: LngLat | null = home
    legs.forEach((l, i) => {
      const walkLeg = l.mode === 'walk'
      if (l.path && l.path.length > 1) {
        features.push({ type: 'Feature', properties: { color: lineColor(l), dashed: walkLeg }, geometry: { type: 'LineString', coordinates: l.path } })
        for (const [lng, lat] of l.path) add({ lat, lng })
      } else if (walkLeg) {
        const next = legs.slice(i + 1).find((x) => x.board?.coords)?.board?.coords ?? to
        if (prev && next) features.push(line([prev, next], lineColor(l), true))
      } else if (l.board?.coords && l.alight?.coords) {
        features.push(line([l.board.coords, l.alight.coords], lineColor(l), false))
      }
      if (!walkLeg) {
        if (l.board?.coords) pts.push({ at: l.board.coords, leg: l, name: l.board.name })
        if (l.alight?.coords) pts.push({ at: l.alight.coords, leg: l, name: l.alight.name })
        prev = l.exit?.coords ?? l.alight?.coords ?? prev
      } else {
        prev = legs.slice(i + 1).find((x) => x.board?.coords)?.board?.coords ?? to
      }
    })

    const markers: maplibregl.Marker[] = []
    const pin = (at: LngLat, el: HTMLElement) => { markers.push(new maplibregl.Marker({ element: el }).setLngLat([at.lng, at.lat]).addTo(m)); add(at) }
    const tag = (cls: string, text: string, color?: string) => {
      const el = document.createElement('div')
      el.className = cls
      if (color) el.style.setProperty('--_c', color)
      el.textContent = text
      return el
    }
    const seen = new Set<string>()
    for (const p of pts) {
      if (seen.has(p.name)) continue
      seen.add(p.name)
      pin(p.at, tag('app-map-stn', p.name, lineColor(p.leg)))
    }
    const last = [...legs].reverse().find((l) => l.mode !== 'walk')
    if (last?.exit?.coords) pin(last.exit.coords, tag('app-map-exit', last.exit.name.replace(/^.*?역\s*/, '')))
    if (home) pin(home, tag('app-map-end app-map-end--home', fromLabel))
    if (to) pin(to, tag('app-map-end', '회사'))

    // 회사 근처: 회사, 내린 역과 출구, 마지막 걷는 길
    const near = new maplibregl.LngLatBounds()
    if (to) near.extend([to.lng, to.lat])
    if (last?.alight?.coords) near.extend([last.alight.coords.lng, last.alight.coords.lat])
    if (last?.exit?.coords) near.extend([last.exit.coords.lng, last.exit.coords.lat])
    for (const [lng, lat] of legs.at(-1)?.mode === 'walk' ? legs.at(-1)!.path ?? [] : []) near.extend([lng, lat])
    views.current = { all: all.isEmpty() ? null : all, near: near.isEmpty() ? null : near }

    m.on('load', () => {
      m.addSource('route', { type: 'geojson', data: { type: 'FeatureCollection', features } })
      m.addLayer({ id: 'route-casing', type: 'line', source: 'route', filter: ['!', ['get', 'dashed']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } })
      m.addLayer({ id: 'route-ride', type: 'line', source: 'route', filter: ['!', ['get', 'dashed']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 5 } })
      m.addLayer({ id: 'route-walk', type: 'line', source: 'route', filter: ['get', 'dashed'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4b5563', 'line-width': 3.5, 'line-dasharray': [0.6, 1.4] } })
    })
    // 서랍이 열리는 동안 틀 크기가 바뀌므로 다 그린 뒤에 한 번 더 맞춘다
    const fit = () => { m.resize(); if (views.current.all) m.fitBounds(views.current.all, { padding: 56, maxZoom: 14, duration: 0 }) }
    fit()
    m.once('load', fit)
    return () => { ro.disconnect(); for (const mk of markers) mk.remove(); m.remove(); mapRef.current = null }
  }, [key])

  const show = (v: 'all' | 'near') => {
    setView(v)
    const m = mapRef.current
    const b = views.current[v]
    if (m && b) m.fitBounds(b, v === 'near' ? { padding: 64, maxZoom: 17, duration: 600 } : { padding: 56, maxZoom: 14, duration: 600 })
  }
  if (!home && !to) return null
  return (
    <div className="app-commute__map">
      <div ref={box} className="app-commute__canvas" role="region" aria-label="출퇴근 경로 지도" />
      <div className="app-commute__views" role="group" aria-label="지도 보기">
        <button type="button" aria-pressed={view === 'all'} onClick={() => show('all')}>전체 경로 보기</button>
        <button type="button" aria-pressed={view === 'near'} onClick={() => show('near')} disabled={!to}>회사 근처 보기</button>
      </div>
      {failed ? <p className="app-commute__failed">지도를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p> : null}
    </div>
  )
}

function line(pts: LngLat[], color: string, dashed: boolean): Feature {
  return { type: 'Feature', properties: { color, dashed }, geometry: { type: 'LineString', coordinates: pts.map((p) => [p.lng, p.lat]) } }
}
