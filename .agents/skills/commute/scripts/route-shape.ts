// 출퇴근 경로의 모양을 그린다. 시간과 타고 내리는 역은 네이버 길찾기(naver-route.ts)가 정하고, 여기서는 지도에 그릴 선만 만든다.
//   탈 것 구간: OpenStreetMap 노선 데이터(Overpass)에서 그 노선의 실제 선로를 찾아, 타는 역에서 내리는 역까지 잘라 쓴다
//   걷기 구간: routing.openstreetmap.de(OSRM 도보)의 실제 걷는 길. 내리는 역은 회사 쪽 출구에서 걷기 시작한다
// 받은 응답은 저장소의 .cache/routes/ 에 남겨 다음에 다시 쓴다(git에 올라가지 않는다).
// 어느 하나가 실패해도 그 구간만 곧은 선으로 두고 나머지는 그린다.
//
//   단독 실행: echo '{"legs":[…],"from":{"lat":…,"lng":…},"to":{…}}' | node .agents/skills/commute/scripts/route-shape.ts
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type LngLat = { lat: number; lng: number }
type Stop = { name: string; coords: LngLat | null }
export type Leg = { mode: string; line: string | null; minutes: number; board: Stop | null; alight: Stop | null; exit?: Stop | null; path?: [number, number][] }

const UA = 'jobvault-commute/0.1 (local personal tool)'
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const OSRM = (a: LngLat, b: LngLat) => `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a.lng.toFixed(6)},${a.lat.toFixed(6)};${b.lng.toFixed(6)},${b.lat.toFixed(6)}?overview=full&geometries=geojson`
const CACHE = join(process.cwd(), '.cache', 'routes')
const say = (line: string) => process.stderr.write(`route-shape  ${line}\n`)

function cached<T>(key: string): T | null {
  const p = join(CACHE, createHash('sha1').update(key).digest('hex').slice(0, 20) + '.json')
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : null
}
function store(key: string, v: unknown) {
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(join(CACHE, createHash('sha1').update(key).digest('hex').slice(0, 20) + '.json'), JSON.stringify(v))
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function overpass<T>(query: string): Promise<T | null> {
  const hit = cached<T>(query)
  if (hit) return hit
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(90_000) })
      if (r.ok) { const j = (await r.json()) as T; store(query, j); return j }
      say(`Overpass ${r.status}, 다시 시도`)
    } catch (e) { say(`Overpass 실패(${(e as Error).message}), 다시 시도`) }
    await sleep(8000 * (i + 1))
  }
  return null
}

let lastOsrm = 0
async function walk(a: LngLat, b: LngLat): Promise<[number, number][] | null> {
  if (dist(a, b) < 30) return [[a.lng, a.lat], [b.lng, b.lat]]
  const url = OSRM(a, b)
  const hit = cached<[number, number][]>(url)
  if (hit) return hit
  const wait = 1100 - (Date.now() - lastOsrm) // 1초에 1건을 넘지 않는다
  if (wait > 0) await sleep(wait)
  lastOsrm = Date.now()
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) })
    const j = (await r.json()) as { code?: string; routes?: { geometry: { coordinates: [number, number][] } }[] }
    const coords = j.code === 'Ok' ? j.routes?.[0]?.geometry.coordinates : null
    if (!coords) return null
    const out = round(simplify(coords, 4))
    store(url, out)
    return out
  } catch (e) {
    say(`도보 경로 실패: ${(e as Error).message}`)
    return null
  }
}

// ---------------------------------------------------------------- 기하
function dist(a: LngLat, b: LngLat): number {
  const R = 6371000, rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
const ll = (p: [number, number]): LngLat => ({ lng: p[0], lat: p[1] })
const round = (pts: [number, number][]) => pts.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5] as [number, number])

// 더글라스-포이커로 점을 줄인다(허용 오차 m)
function simplify(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts
  const off = (p: [number, number], a: [number, number], b: [number, number]) => {
    const kx = 111320 * Math.cos((a[1] * Math.PI) / 180), ky = 110540
    const ax = a[0] * kx, ay = a[1] * ky, bx = b[0] * kx - ax, by = b[1] * ky - ay, px = p[0] * kx - ax, py = p[1] * ky - ay
    const len = bx * bx + by * by
    const t = len ? Math.max(0, Math.min(1, (px * bx + py * by) / len)) : 0
    return Math.hypot(px - t * bx, py - t * by)
  }
  let max = 0, idx = 0
  for (let i = 1; i < pts.length - 1; i++) { const d = off(pts[i]!, pts[0]!, pts.at(-1)!); if (d > max) { max = d; idx = i } }
  if (max <= tol) return [pts[0]!, pts.at(-1)!]
  return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)]
}

// ---------------------------------------------------------------- 선로
// 네이버 노선 이름(2호선, 신분당, 수인분당, 경의중앙)을 OSM 노선 이름(서울 지하철 2호선, 신분당선, 수인·분당선)에 맞추는 정규식
function lineRegex(line: string): string {
  const core = line.replace(/(지하철|선)$/, '').trim()
  return [...core].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.?')
}

type OsmRel = { type: string; tags?: Record<string, string>; members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[] }

// 그 노선의 선로 조각을 그래프로 묶고, 타는 역에서 내리는 역까지 가장 짧은 길을 찾는다
async function railPath(line: string, a: LngLat, b: LngLat): Promise<[number, number][] | null> {
  const pad = 0.03
  const bbox = [Math.min(a.lat, b.lat) - pad, Math.min(a.lng, b.lng) - pad, Math.max(a.lat, b.lat) + pad, Math.max(a.lng, b.lng) + pad].map((x) => x.toFixed(4)).join(',')
  const re = lineRegex(line)
  const q = `[out:json][timeout:60];rel["route"~"^(subway|train|light_rail|monorail)$"]["name"~"${re}"](${bbox});out geom;`
  const data = await overpass<{ elements: OsmRel[] }>(q)
  if (!data) return null
  const key = (lat: number, lon: number) => `${lat.toFixed(6)},${lon.toFixed(6)}`
  const pos = new Map<string, [number, number]>()
  const adj = new Map<string, { to: string; w: number }[]>()
  const link = (u: string, v: string, w: number) => {
    if (!adj.has(u)) adj.set(u, [])
    adj.get(u)!.push({ to: v, w })
  }
  for (const rel of data.elements) {
    for (const m of rel.members ?? []) {
      if (m.type !== 'way' || !m.geometry || /platform|stop/.test(m.role)) continue
      for (let i = 0; i < m.geometry.length; i++) {
        const p = m.geometry[i]!
        const k = key(p.lat, p.lon)
        pos.set(k, [p.lon, p.lat])
        if (i > 0) {
          const q2 = m.geometry[i - 1]!
          const k2 = key(q2.lat, q2.lon)
          const w = dist({ lat: p.lat, lng: p.lon }, { lat: q2.lat, lng: q2.lon })
          link(k, k2, w)
          link(k2, k, w)
        }
      }
    }
  }
  if (pos.size === 0) return null
  const nearest = (t: LngLat) => {
    let best = '', bd = Infinity
    for (const [k, p] of pos) { const d = dist(t, ll(p)); if (d < bd) { bd = d; best = k } }
    return { k: best, d: bd }
  }
  const s = nearest(a), t = nearest(b)
  if (s.d > 600 || t.d > 600) return null // 그 역 근처에 이 노선 선로가 없다(이름을 잘못 맞춘 것)
  // 다익스트라(간단한 배열 큐. 노선 하나라 점이 많지 않다). 방향마다 선로가 따로 그려진 노선이 있어서
  // 내리는 역에 가장 가까운 점이 닿지 않을 수 있다. 그래서 끝까지 퍼진 뒤 닿은 점 가운데 내리는 역에 가장 가까운 점에서 멈춘다
  const distMap = new Map<string, number>([[s.k, 0]])
  const prev = new Map<string, string>()
  const open = new Set<string>([s.k])
  while (open.size) {
    let u = '', du = Infinity
    for (const k of open) { const d = distMap.get(k)!; if (d < du) { du = d; u = k } }
    open.delete(u)
    for (const { to, w } of adj.get(u) ?? []) {
      const nd = du + w
      if (nd < (distMap.get(to) ?? Infinity)) { distMap.set(to, nd); prev.set(to, u); open.add(to) }
    }
  }
  let end = '', endD = Infinity
  for (const k of distMap.keys()) { const d = dist(b, ll(pos.get(k)!)); if (d < endD) { endD = d; end = k } }
  if (endD > 600) return null
  const path: [number, number][] = []
  for (let k: string | undefined = end; k; k = prev.get(k)) path.push(pos.get(k)!)
  path.reverse()
  return round(simplify(path, 8))
}

// 내리는 역 둘레 출구 가운데 다음 목적지(회사나 갈아탈 곳)에 가장 가까운 것
async function bestExit(station: Stop, next: LngLat): Promise<Stop | null> {
  if (!station.coords) return null
  const { lat, lng } = station.coords
  const data = await overpass<{ elements: { lat: number; lon: number; tags?: Record<string, string> }[] }>(`[out:json][timeout:30];node["railway"="subway_entrance"](around:400,${lat.toFixed(5)},${lng.toFixed(5)});out;`)
  const list = (data?.elements ?? []).map((e) => ({ at: { lat: e.lat, lng: e.lon }, ref: (e.tags?.ref ?? '').trim() }))
  if (list.length === 0) return null
  const best = list.reduce((x, y) => (dist(y.at, next) < dist(x.at, next) ? y : x))
  return { name: /^\d+(-\d+)?$/.test(best.ref) ? `${station.name} ${best.ref}번 출구` : `${station.name} 출구`, coords: best.at }
}

// 네이버 검색으로 좌표를 못 얻은 역: OpenStreetMap에서 같은 이름의 역 가운데 힌트 지점에 가장 가까운 것
async function stationCoords(name: string, near: LngLat): Promise<LngLat | null> {
  const core = name.replace(/역$/, '').replace(/[.*+?^${}()|[\]\\"]/g, '')
  if (!core) return null
  const data = await overpass<{ elements: { lat?: number; lon?: number; center?: { lat: number; lon: number } }[] }>(
    `[out:json][timeout:40];nwr["railway"~"^(station|halt)$"]["name"~"^${core}(역)?$"](around:40000,${near.lat.toFixed(4)},${near.lng.toFixed(4)});out center;`)
  const pts = (data?.elements ?? []).map((e) => (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lng: e.lon } : e.center ? { lat: e.center.lat, lng: e.center.lon } : null)).filter(Boolean) as LngLat[]
  if (pts.length === 0) return null
  return pts.reduce((x, y) => (dist(y, near) < dist(x, near) ? y : x))
}

// 구간마다 path(지도에 그릴 [경도, 위도] 목록)를 채운다. 마지막 하차 역에는 회사 쪽 출구(exit)를 붙인다
export async function shapeLegs(legs: Leg[], from: LngLat | null, to: LngLat | null): Promise<Leg[]> {
  const out: Leg[] = legs.map((l) => ({ ...l, board: l.board ? { ...l.board } : null, alight: l.alight ? { ...l.alight } : null, path: [], exit: l.exit ?? null }))
  const rides = out.filter((l) => l.mode !== 'walk')
  // 좌표가 빈 역은 이름으로 찾는다. 힌트는 같은 구간의 다른 역, 없으면 회사나 집
  for (const l of rides) {
    if (l.mode !== 'subway') continue
    for (const end of ['board', 'alight'] as const) {
      const st = l[end]
      if (!st || st.coords) continue
      const hint = (end === 'board' ? l.alight?.coords : l.board?.coords) ?? to ?? from
      if (!hint) continue
      const at = await stationCoords(st.name, hint)
      if (at) { st.coords = at; for (const o of rides) for (const e of ['board', 'alight'] as const) if (o[e]?.name === st.name && !o[e]!.coords) o[e]!.coords = at }
      else say(`${st.name} 좌표를 찾지 못했습니다`)
    }
  }
  // 탈 것: 지하철은 선로, 버스는 곧은 선(버스 노선 모양은 다루지 않는다)
  for (const l of rides) {
    const a = l.board?.coords, b = l.alight?.coords
    if (!a || !b) continue
    const p = l.mode === 'subway' && l.line ? await railPath(l.line, a, b) : null
    l.path = p ?? [[a.lng, a.lat], [b.lng, b.lat]]
    if (!p && l.mode === 'subway') say(`${l.line} 선로를 찾지 못해 곧은 선으로 둡니다`)
  }
  // 마지막 하차 역의 출구
  const lastRide = rides.at(-1)
  if (lastRide?.mode === 'subway' && lastRide.alight && to) lastRide.exit = await bestExit(lastRide.alight, to)
  // 걷기: 앞 지점(집, 하차 역이나 출구)에서 다음 지점(타는 역, 회사)까지
  let prev: LngLat | null = from
  for (let i = 0; i < out.length; i++) {
    const l = out[i]!
    if (l.mode !== 'walk') { prev = l.exit?.coords ?? l.alight?.coords ?? prev; continue }
    const next = out.slice(i + 1).find((x) => x.board?.coords)?.board?.coords ?? to
    if (prev && next) l.path = (await walk(prev, next)) ?? [[prev.lng, prev.lat], [next.lng, next.lat]]
    prev = next
  }
  return out
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}') as { legs?: Leg[]; from?: LngLat | null; to?: LngLat | null }
  const legs = await shapeLegs(input.legs ?? [], input.from ?? null, input.to ?? null)
  console.log(JSON.stringify({ ok: true, legs }))
}
