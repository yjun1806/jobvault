// 출퇴근 경로의 모양을 그린다. 시간과 타고 내리는 역은 네이버 길찾기(naver-route.ts)가 정하고, 여기서는 지도에 그릴 선만 만든다.
//   탈 것 구간: 지하철은 저장소에 넣어 둔 수도권 노선 데이터(../data/, rail-data.ts)에서 그 노선의 선로를 찾아, 타는 역에서 내리는 역까지 잘라 쓴다.
//              데이터에 없는 노선만 OpenStreetMap Overpass에서 받는다
//   걷기 구간: routing.openstreetmap.de(OSRM 도보)의 실제 걷는 길. 내리는 역은 회사 쪽 출구에서 걷기 시작한다
// 받은 응답은 저장소의 .cache/routes/ 에 남겨 다음에 다시 쓴다(git에 올라가지 않는다). 실패도 10분 동안 남겨 같은 실패를 되풀이하지 않는다.
// 어느 하나가 실패해도 그 구간만 곧은 선으로 두고 나머지는 그린다.
//
//   단독 실행: echo '{"legs":[…],"from":{"lat":…,"lng":…},"to":{…}}' | node .agents/skills/commute/scripts/route-shape.ts
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildGraph, dist, lineCacheKey, lineRegex, railBetween, round5, simplify, type Graph, type LngLat, type Pt } from './geo.ts'
import { findStation, inCoverage, lineGraph, loadRailData, nearestExit, type RailData } from './rail-data.ts'

export type { LngLat } from './geo.ts'
type Stop = { name: string; coords: LngLat | null }
export type Leg = { mode: string; line: string | null; minutes: number; board: Stop | null; alight: Stop | null; exit?: Stop | null; path?: [number, number][] }

const UA = 'jobvault-commute/0.1 (local personal tool)'
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const OSRM = (a: LngLat, b: LngLat) => `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${a.lng.toFixed(6)},${a.lat.toFixed(6)};${b.lng.toFixed(6)},${b.lat.toFixed(6)}?overview=full&geometries=geojson`
const CACHE = join(process.cwd(), '.cache', 'routes')
const FAIL_TTL_MS = 10 * 60_000
const say = (line: string) => process.stderr.write(`route-shape  ${line}\n`)

const fileOf = (key: string) => join(CACHE, createHash('sha1').update(key).digest('hex').slice(0, 20) + '.json')
type Failed = { __failedAt: number }
const isFailed = (v: unknown): v is Failed => typeof v === 'object' && v !== null && '__failedAt' in v

// 저장된 응답. 실패 기록이 아직 신선하면 'failed', 아무것도 없으면 null
function cached<T>(key: string): T | 'failed' | null {
  const p = fileOf(key)
  if (!existsSync(p)) return null
  try {
    const v = JSON.parse(readFileSync(p, 'utf8')) as T | Failed
    if (isFailed(v)) return Date.now() - v.__failedAt < FAIL_TTL_MS ? 'failed' : null
    return v
  } catch { return null }
}
function store(key: string, v: unknown) {
  mkdirSync(CACHE, { recursive: true })
  writeFileSync(fileOf(key), JSON.stringify(v))
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Overpass 질의. 같은 열쇠의 응답이 있으면 다시 묻지 않는다. 두 번 시도하고 모두 실패하면 10분 동안 실패로 기억한다
async function overpass<T>(query: string, cacheKey = query): Promise<T | null> {
  const hit = cached<T>(cacheKey)
  if (hit === 'failed') return null
  if (hit) return hit
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(60_000) })
      if (r.ok) { const j = (await r.json()) as T; store(cacheKey, j); return j }
      say(`Overpass ${r.status}${i === 0 ? ', 다시 시도' : ''}`)
    } catch (e) { say(`Overpass 실패(${(e as Error).message})${i === 0 ? ', 다시 시도' : ''}`) }
    if (i === 0) await sleep(3000)
  }
  store(cacheKey, { __failedAt: Date.now() } satisfies Failed)
  return null
}

// 도보 길찾기 서버에는 1초에 1건을 넘지 않게 요청 시각을 미리 나눠 준다. 여러 구간을 한꺼번에 불러도 시작이 1.1초씩 벌어진다
let nextOsrmSlot = 0
async function walk(a: LngLat, b: LngLat): Promise<Pt[] | null> {
  if (dist(a, b) < 30) return [[a.lng, a.lat], [b.lng, b.lat]]
  const url = OSRM(a, b)
  const hit = cached<Pt[]>(url)
  if (hit === 'failed') return null
  if (hit) return hit
  const at = Math.max(Date.now(), nextOsrmSlot)
  nextOsrmSlot = at + 1100
  if (at > Date.now()) await sleep(at - Date.now())
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) })
    const j = (await r.json()) as { code?: string; routes?: { geometry: { coordinates: Pt[] } }[] }
    const coords = j.code === 'Ok' ? j.routes?.[0]?.geometry.coordinates : null
    if (!coords) return null
    const out = round5(simplify(coords, 4))
    store(url, out)
    return out
  } catch (e) {
    say(`도보 경로 실패: ${(e as Error).message}`)
    store(url, { __failedAt: Date.now() } satisfies Failed)
    return null
  }
}

// ---------------------------------------------------------------- 선로
type OsmRel = { type: string; tags?: Record<string, string>; members?: { type: string; role: string; geometry?: { lat: number; lon: number }[] }[] }

// 저장된 데이터에 없는 노선: Overpass에서 노선 모양을 받는다. 캐시 열쇠는 노선 이름과 0.1도 칸으로 맞춘 범위다.
// 타는 역과 내리는 역이 달라도 같은 노선의 가까운 구간이면 응답을 함께 쓴다
async function railFromOverpass(line: string, a: LngLat, b: LngLat): Promise<Pt[] | null> {
  const pad = 0.1
  const lo = (x: number) => (Math.floor((x - pad) * 10) / 10).toFixed(1)
  const hi = (x: number) => (Math.ceil((x + pad) * 10) / 10).toFixed(1)
  const bbox = [lo(Math.min(a.lat, b.lat)), lo(Math.min(a.lng, b.lng)), hi(Math.max(a.lat, b.lat)), hi(Math.max(a.lng, b.lng))].join(',')
  const q = `[out:json][timeout:60];rel["route"~"^(subway|train|light_rail|monorail)$"]["name"~"${lineRegex(line)}"](${bbox});out geom;`
  const data = await overpass<{ elements: OsmRel[] }>(q, `${lineCacheKey(line)}|${bbox}`)
  if (!data) return null
  const ways: Pt[][] = []
  for (const rel of data.elements) {
    for (const m of rel.members ?? []) {
      if (m.type !== 'way' || !m.geometry || /platform|stop/.test(m.role)) continue
      ways.push(m.geometry.map((p) => [Math.round(p.lon * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5] as Pt))
    }
  }
  return ways.length ? railOnGraph(buildGraph(ways), a, b) : null
}

function railOnGraph(g: Graph, a: LngLat, b: LngLat): Pt[] | null {
  const p = railBetween(g, a, b)
  return p ? round5(simplify(p, 8)) : null
}

async function railPath(data: RailData | null, line: string, a: LngLat, b: LngLat): Promise<Pt[] | null> {
  const g = data ? lineGraph(data, line) : null
  if (g) {
    const p = railOnGraph(g, a, b)
    if (p) return p
  }
  // 저장된 노선이 있는데 역 근처에 닿지 않으면 이름을 잘못 맞춘 것이다. Overpass로 물어도 같은 결과가 나오므로 묻지 않는다
  if (g) return null
  return railFromOverpass(line, a, b)
}

// 내리는 역 둘레 출구 가운데 다음 목적지(회사나 갈아탈 곳)에 가장 가까운 것
const exitStop = (stationName: string, e: { ref: string; at: LngLat }): Stop => ({ name: /^\d+(-\d+)?$/.test(e.ref) ? `${stationName} ${e.ref}번 출구` : `${stationName} 출구`, coords: e.at })

async function bestExit(data: RailData | null, station: Stop, next: LngLat): Promise<Stop | null> {
  if (!station.coords) return null
  if (data && inCoverage(data, station.coords)) {
    const e = nearestExit(data, station.coords, next)
    return e ? exitStop(station.name, e) : null
  }
  const { lat, lng } = station.coords
  const res = await overpass<{ elements: { lat: number; lon: number; tags?: Record<string, string> }[] }>(`[out:json][timeout:30];node["railway"="subway_entrance"](around:400,${lat.toFixed(5)},${lng.toFixed(5)});out;`)
  const list = (res?.elements ?? []).map((e) => ({ at: { lat: e.lat, lng: e.lon }, ref: (e.tags?.ref ?? '').trim() }))
  if (list.length === 0) return null
  return exitStop(station.name, list.reduce((x, y) => (dist(y.at, next) < dist(x.at, next) ? y : x)))
}

// 저장된 데이터에도 없는 역: OpenStreetMap에서 같은 이름의 역 가운데 힌트 지점에 가장 가까운 것
async function stationFromOverpass(name: string, near: LngLat): Promise<LngLat | null> {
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
  const data = loadRailData()
  const out: Leg[] = legs.map((l) => ({ ...l, board: l.board ? { ...l.board } : null, alight: l.alight ? { ...l.alight } : null, path: [], exit: l.exit ?? null }))
  const rides = out.filter((l) => l.mode !== 'walk')
  // 좌표가 빈 지하철 역은 이름으로 찾는다. 저장된 데이터를 먼저 보고, 없으면 Overpass. 힌트는 같은 구간의 다른 역, 없으면 회사나 집
  for (const l of rides) {
    if (l.mode !== 'subway') continue
    const g = data && l.line ? lineGraph(data, l.line) : null
    for (const end of ['board', 'alight'] as const) {
      const st = l[end]
      if (!st || st.coords) continue
      const hint = (end === 'board' ? l.alight?.coords : l.board?.coords) ?? to ?? from
      if (!hint) continue
      const at = (data ? findStation(data, st.name, hint, g, Infinity) : null) ?? (await stationFromOverpass(st.name, hint))
      if (at) st.coords = at // 같은 이름의 역도 노선마다 따로 찾는다(환승역은 노선마다 점이 다르다)
      else say(`${st.name} 좌표를 찾지 못했습니다`)
    }
  }
  // 탈 것: 지하철은 선로, 버스는 곧은 선(버스 노선 모양은 다루지 않는다)
  for (const l of rides) {
    const a = l.board?.coords, b = l.alight?.coords
    if (!a || !b) continue
    const p = l.mode === 'subway' && l.line ? await railPath(data, l.line, a, b) : null
    l.path = p ?? [[a.lng, a.lat], [b.lng, b.lat]]
    if (!p && l.mode === 'subway') say(`${l.line} 선로를 찾지 못해 곧은 선으로 둡니다`)
  }
  // 마지막 하차 역의 출구
  const lastRide = rides.at(-1)
  if (lastRide?.mode === 'subway' && lastRide.alight && to) lastRide.exit = await bestExit(data, lastRide.alight, to)
  // 걷기: 앞 지점(집, 하차 역이나 출구)에서 다음 지점(타는 역, 회사)까지. 끝점을 먼저 정하고 도보 길찾기는 한꺼번에 부른다
  const jobs: { leg: Leg; a: LngLat; b: LngLat }[] = []
  let prev: LngLat | null = from
  for (let i = 0; i < out.length; i++) {
    const l = out[i]!
    if (l.mode !== 'walk') { prev = l.exit?.coords ?? l.alight?.coords ?? prev; continue }
    const next = out.slice(i + 1).find((x) => x.board?.coords)?.board?.coords ?? to
    if (prev && next) jobs.push({ leg: l, a: prev, b: next })
    prev = next
  }
  await Promise.all(jobs.map(async ({ leg, a, b }) => { leg.path = (await walk(a, b)) ?? [[a.lng, a.lat], [b.lng, b.lat]] }))
  return out
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}') as { legs?: Leg[]; from?: LngLat | null; to?: LngLat | null }
  const legs = await shapeLegs(input.legs ?? [], input.from ?? null, input.to ?? null)
  console.log(JSON.stringify({ ok: true, legs }))
}
