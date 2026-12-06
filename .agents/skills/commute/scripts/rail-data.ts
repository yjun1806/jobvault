// 저장소에 넣어 둔 수도권 철도 데이터(../data/*.json, build-rail-data.ts가 OpenStreetMap에서 받은 것)를 읽는다.
// 노선 모양, 역 좌표, 지하철 출구를 인터넷 없이 찾는다. 데이터에 없는 노선과 역은 null을 돌려주고, 부르는 쪽이 Overpass로 떨어진다.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { buildGraph, dist, lineRegex, nearestNode, type Graph, type LngLat, type Pt } from './geo.ts'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'data')

const pt = z.tuple([z.number(), z.number()])
const linesFile = z.object({ bbox: z.string(), lines: z.array(z.object({ name: z.string(), ways: z.array(z.array(pt)) })) })
const stationsFile = z.object({ stations: z.array(z.tuple([z.string(), z.number(), z.number()])) })
const exitsFile = z.object({ exits: z.array(z.tuple([z.string(), z.number(), z.number()])) })

export type RailData = {
  lines: { name: string; ways: Pt[][] }[]
  stations: Map<string, LngLat[]> // 역 이름("역" 뺀 것) → 같은 이름의 점들(노선마다 따로 찍혀 있다)
  exits: { ref: string; at: LngLat }[]
  bbox: { south: number; west: number; north: number; east: number }
}

function read<T>(file: string, schema: z.ZodType<T>): T | null {
  const p = join(DIR, file)
  if (!existsSync(p)) return null
  const parsed = schema.safeParse(JSON.parse(readFileSync(p, 'utf8')))
  return parsed.success ? parsed.data : null
}

// 역 이름을 데이터의 이름과 맞춘다: "서울역", "강남역(2호선)" → "서울", "강남".
export const stationKey = (name: string): string => name.replace(/\(.*\)\s*$/, '').replace(/\s+/g, '').replace(/역$/, '')

export function indexStations(list: [string, number, number][]): Map<string, LngLat[]> {
  const m = new Map<string, LngLat[]>()
  for (const [name, lat, lng] of list) {
    const k = stationKey(name)
    const arr = m.get(k)
    if (arr) arr.push({ lat, lng })
    else m.set(k, [{ lat, lng }])
  }
  return m
}

let memo: RailData | null | undefined
export function loadRailData(): RailData | null {
  if (memo !== undefined) return memo
  try {
    const l = read('rail-lines.json', linesFile)
    const s = read('rail-stations.json', stationsFile)
    const e = read('rail-exits.json', exitsFile)
    if (!l || !s || !e) return (memo = null)
    const [south, west, north, east] = l.bbox.split(',').map(Number) as [number, number, number, number]
    memo = { lines: l.lines, stations: indexStations(s.stations), exits: e.exits.map(([ref, lat, lng]) => ({ ref, at: { lat, lng } })), bbox: { south, west, north, east } }
  } catch {
    memo = null
  }
  return memo
}

export const inCoverage = (d: RailData, p: LngLat): boolean => p.lat >= d.bbox.south && p.lat <= d.bbox.north && p.lng >= d.bbox.west && p.lng <= d.bbox.east

// 노선 이름이 맞는 모든 선로 조각으로 만든 그래프. 노선마다 한 번만 만든다
const graphs = new Map<string, Graph | null>()
export function lineGraph(d: RailData, line: string): Graph | null {
  const re = lineRegex(line)
  if (graphs.has(re)) return graphs.get(re)!
  const rx = new RegExp(re)
  const ways = d.lines.filter((l) => rx.test(l.name)).flatMap((l) => l.ways)
  const g = ways.length ? buildGraph(ways) : null
  graphs.set(re, g)
  return g
}

// 같은 이름의 역 점들 가운데 하나를 고른다. 노선 그래프가 있으면 그 선로에 300m 안으로 닿는 점을 먼저 보고, 그 가운데 힌트 지점에 가장 가까운 것
export function findStation(d: RailData, name: string, near: LngLat, graph?: Graph | null, maxM = 40_000): LngLat | null {
  const cands = d.stations.get(stationKey(name))
  if (!cands?.length) return null
  const onLine = graph ? cands.filter((c) => nearestNode(graph, c).d < 300) : []
  const pool = onLine.length ? onLine : cands
  const best = pool.reduce((x, y) => (dist(y, near) < dist(x, near) ? y : x))
  return dist(best, near) <= maxM ? best : null
}

// 역 둘레(기본 400m)의 출구 가운데 다음 목적지에 가장 가까운 것
export function nearestExit(d: RailData, station: LngLat, next: LngLat, radius = 400): { ref: string; at: LngLat } | null {
  const around = d.exits.filter((e) => dist(e.at, station) <= radius)
  if (around.length === 0) return null
  return around.reduce((x, y) => (dist(y.at, next) < dist(x.at, next) ? y : x))
}
