// 수도권 지하철과 광역철도의 노선 모양, 역, 출구 좌표를 OpenStreetMap에서 한 번 받아 ../data/ 에 JSON으로 저장한다.
// 출퇴근 경로를 그릴 때(route-shape.ts) 이 파일을 먼저 쓰고, 없는 노선이나 역만 Overpass로 찾는다.
//
//   node .agents/skills/commute/scripts/build-rail-data.ts
//
// 노선이 새로 생기거나 바뀌었을 때만 다시 만든다. Overpass 서버가 느리니 자주 돌리지 않는다(세 번 요청, 몇 분).
// 데이터 출처와 라이선스는 ../data/README.md 에 있다.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { simplify } from './geo.ts'

const OVERPASS = 'https://overpass-api.de/api/interpreter'
const UA = 'jobvault-commute/0.1 (local personal tool)'
const BBOX = '36.9,126.3,38.3,127.9' // 수도권(남, 서, 북, 동)
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data')
const say = (line: string) => process.stderr.write(`build-rail-data  ${line}\n`)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function overpass<T>(query: string): Promise<T> {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(OVERPASS, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query), signal: AbortSignal.timeout(280_000) })
      if (r.ok) return (await r.json()) as T
      say(`Overpass ${r.status}, 다시 시도`)
    } catch (e) { say(`Overpass 실패(${(e as Error).message}), 다시 시도`) }
    await sleep(15_000 * (i + 1))
  }
  throw new Error('Overpass에서 받지 못했습니다')
}

type Rel = { tags?: Record<string, string>; members?: { type: string; ref: number; role: string }[] }
type Way = { id: number; geometry?: { lat: number; lon: number }[] }

// 같은 노선의 방향별, 급행별 관계를 한 노선으로 묶는다("수도권 전철 1호선: 소요산 → 인천 급행" → "수도권 전철 1호선")
const lineName = (name: string) => name.replace(/:.*$/, '').replace(/\s*(급행|특급)$/, '').trim()
const r5 = (n: number) => Math.round(n * 1e5) / 1e5

say('노선 관계와 선로 받는 중')
const lines = await overpass<{ elements: (Rel & { type: string })[] & Way[] }>(
  `[out:json][timeout:250];
(rel["route"~"^(subway|light_rail|monorail)$"](${BBOX});rel["route"="train"]["name"~"수도권|수인|분당|경의|중앙선|신분당|공항철도|경춘|경강|서해|광역급행|교외"](${BBOX}););
out body;way(r);out geom;`,
)
const rels = lines.elements.filter((e) => (e as { type: string }).type === 'relation') as Rel[]
const ways = new Map((lines.elements.filter((e) => (e as { type: string }).type === 'way') as unknown as Way[]).map((w) => [w.id, w]))
const byLine = new Map<string, Set<number>>()
for (const rel of rels) {
  const name = lineName(rel.tags?.name ?? '')
  if (!name) continue
  const set = byLine.get(name) ?? new Set<number>()
  for (const m of rel.members ?? []) if (m.type === 'way' && !/platform|stop/.test(m.role)) set.add(m.ref)
  byLine.set(name, set)
}
const lineOut = [...byLine].map(([name, ids]) => ({
  name,
  // 선로 조각마다 점을 5m 오차로 줄인다. 조각의 양 끝은 남아 서로 이어진다
  ways: [...ids].map((id) => ways.get(id)?.geometry).filter((g): g is { lat: number; lon: number }[] => Boolean(g) && g!.length > 1)
    .map((g) => simplify(g.map((p) => [p.lon, p.lat] as [number, number]), 5).map(([x, y]) => [r5(x), r5(y)])),
})).filter((l) => l.ways.length > 0)

await sleep(5000)
say('역 받는 중')
const st = await overpass<{ elements: { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] }>(
  `[out:json][timeout:120];nwr["railway"~"^(station|halt)$"]["name"](${BBOX});out center tags;`)
const stations = st.elements.flatMap((e) => {
  const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon
  return lat === undefined || lon === undefined || !e.tags?.name ? [] : [[e.tags.name, r5(lat), r5(lon)] as const]
})

await sleep(5000)
say('출구 받는 중')
const ex = await overpass<{ elements: { lat: number; lon: number; tags?: Record<string, string> }[] }>(
  `[out:json][timeout:120];node["railway"="subway_entrance"](${BBOX});out;`)
const exits = ex.elements.map((e) => [(e.tags?.ref ?? '').trim(), r5(e.lat), r5(e.lon)] as const)

mkdirSync(OUT, { recursive: true })
const write = (file: string, v: unknown) => { const s = JSON.stringify(v); writeFileSync(join(OUT, file), s); say(`${file} ${(s.length / 1024).toFixed(0)}KB`) }
const meta = { generatedAt: new Date().toISOString().slice(0, 10), bbox: BBOX, source: 'OpenStreetMap contributors, ODbL 1.0' }
write('rail-lines.json', { ...meta, lines: lineOut })
write('rail-stations.json', { ...meta, stations })
write('rail-exits.json', { ...meta, exits })
say(`노선 ${lineOut.length}개, 역 ${stations.length}곳, 출구 ${exits.length}곳`)
