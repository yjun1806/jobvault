import { describe, expect, it } from 'vitest'
import { buildGraph, nearestNode, coordsToToken, densify, dijkstra, directionsUrl, dist, lineCacheKey, lineRegex, MinHeap, railBetween, simplify, tokenToCoords, type Pt } from '../.agents/skills/commute/scripts/geo.ts'
import { findStation, indexStations, inCoverage, lineGraph, loadRailData, nearestExit, stationKey } from '../.agents/skills/commute/scripts/rail-data.ts'

describe('최소 힙', () => {
  it('넣은 순서와 상관없이 작은 값부터 나온다', () => {
    const h = new MinHeap()
    for (const [k, d] of [['c', 3], ['a', 1], ['e', 5], ['b', 2], ['d', 4], ['a2', 1]] as const) h.push(k, d)
    const out: number[] = []
    for (let x = h.pop(); x; x = h.pop()) out.push(x.d)
    expect(out).toEqual([1, 1, 2, 3, 4, 5])
    expect(h.pop()).toBeUndefined()
  })
})

// 가로로 놓인 선로 A-B-C-D-E(경도 0.001씩 떨어짐)와 B에서 갈라져 E로 이어지는 우회로 B-X-E
const line: Pt[] = [[127.0, 37.5], [127.001, 37.5], [127.002, 37.5], [127.003, 37.5], [127.004, 37.5]]
const detour: Pt[] = [[127.001, 37.5], [127.002, 37.51], [127.004, 37.5]]

describe('다익스트라와 선로 사이 경로', () => {
  const g = buildGraph([line, detour])
  const at = (p: Pt) => ({ lng: p[0], lat: p[1] })

  it('가장 짧은 길을 고른다(우회로가 아니라 곧은 선로)', () => {
    const path = railBetween(g, at(line[0]!), at(line[4]!))!
    expect(path[0]).toEqual(line[0])
    expect(path.at(-1)).toEqual(line[4])
    expect(path.every(([, y]) => y === 37.5)).toBe(true)
  })

  it('모든 점까지의 거리가 한 점씩 직접 더한 값과 같다', () => {
    const { dist: d } = dijkstra(g, '127.00000,37.50000')
    const straight = dist(at(line[0]!), at(line[4]!))
    expect(d.get('127.00400,37.50000')!).toBeCloseTo(straight, 0)
  })

  it('역 근처에 선로가 없으면 null이다', () => {
    expect(railBetween(g, { lat: 38.5, lng: 128 }, at(line[4]!))).toBeNull()
    expect(railBetween(buildGraph([]), at(line[0]!), at(line[1]!))).toBeNull()
  })

  it('한 변이 100m를 넘으면 중간 점을 끼워 가까운 점을 찾을 수 있다', () => {
    const long = buildGraph([[[127.0, 37.5], [127.02, 37.5]]]) // 약 1.8km짜리 한 변
    expect(long.pos.size).toBeGreaterThan(15)
    expect(railBetween(long, { lat: 37.5, lng: 127.01 }, { lat: 37.5, lng: 127.02 })).not.toBeNull()
    expect(densify([127, 37.5], [127.0005, 37.5])).toHaveLength(2)
  })

  it('큰 그래프에서도 끝난다', () => {
    const grid: Pt[][] = []
    for (let i = 0; i < 60; i++) grid.push(Array.from({ length: 60 }, (_, j) => [127 + j * 0.0005, 37.5 + i * 0.0005] as Pt))
    for (let j = 0; j < 60; j++) grid.push(Array.from({ length: 60 }, (_, i) => [127 + j * 0.0005, 37.5 + i * 0.0005] as Pt))
    const big = buildGraph(grid)
    const p = railBetween(big, { lat: 37.5, lng: 127 }, { lat: 37.529, lng: 127.0295 })!
    expect(p.length).toBeGreaterThan(2)
  })
})

describe('simplify', () => {
  it('곧은 선의 중간 점은 지우고 꺾이는 점은 남긴다', () => {
    const s = simplify([[127, 37.5], [127.001, 37.5], [127.002, 37.5], [127.002, 37.502]], 5)
    expect(s).toEqual([[127, 37.5], [127.002, 37.5], [127.002, 37.502]])
  })
})

describe('노선 이름', () => {
  it('N호선은 서울 지하철과 수도권 전철만 맞고 인천 도시철도는 맞지 않는다', () => {
    const rx = new RegExp(lineRegex('1호선'))
    expect(rx.test('수도권 전철 1호선')).toBe(true)
    expect(rx.test('서울 지하철 1호선')).toBe(true)
    expect(rx.test('인천 도시철도 1호선')).toBe(false)
    expect(new RegExp(lineRegex('2호선지하철')).test('서울 지하철 2호선 성수지선')).toBe(true)
  })
  it('네이버 이름이 OSM 이름과 달라도 맞춘다', () => {
    expect(new RegExp(lineRegex('수인분당')).test('수인·분당선')).toBe(true)
    expect(new RegExp(lineRegex('경의중앙')).test('경의·중앙선')).toBe(true)
    expect(new RegExp(lineRegex('공항')).test('인천국제공항철도 일반열차')).toBe(true)
    expect(new RegExp(lineRegex('공항')).test('인천국제공항 셔틀트레인')).toBe(false)
  })
  it('캐시 열쇠는 노선 이름만으로 정해진다', () => {
    expect(lineCacheKey('9호선')).toBe(lineCacheKey('9호선지하철'))
    expect(lineCacheKey('9호선')).not.toBe(lineCacheKey('8호선'))
  })
})

describe('네이버 위치 값', () => {
  it('실제 길찾기 주소의 값을 좌표로 바꾸고 다시 같은 값으로 만든다', () => {
    const c = tokenToCoords('3yYEUe,2AJLqb')!
    expect(c.lng).toBeCloseTo(126.5251, 3)
    expect(c.lat).toBeCloseTo(37.512, 3)
    expect(coordsToToken(c, '영종역').startsWith('3yYEUe,2AJLqb,')).toBe(true)
  })
  it('엉뚱한 값은 null이다', () => {
    expect(tokenToCoords('abc')).toBeNull()
    expect(tokenToCoords('!!,##')).toBeNull()
    expect(tokenToCoords('0,0')).toBeNull()
  })
  it('이름의 쉼표와 빗금은 공백으로 바꿔 값이 깨지지 않게 한다', () => {
    const t = coordsToToken({ lat: 37.5, lng: 127 }, '서울 강남구 언주로 620, 9층')
    expect(t.split(',')).toHaveLength(5)
    expect(directionsUrl(t, t, 'transit')).toMatch(/^https:\/\/map\.naver\.com\/p\/directions\/.+\/.+\/-\/transit$/)
    expect(directionsUrl(t, t, 'transit')).toContain(encodeURIComponent('서울 강남구 언주로 620  9층'))
  })
})

describe('역 찾기', () => {
  it('이름의 「역」과 괄호를 떼고 맞춘다', () => {
    expect(stationKey('서울역')).toBe('서울')
    expect(stationKey('강남역(2호선)')).toBe('강남')
    expect(stationKey('선정릉')).toBe('선정릉')
  })
  const d = {
    lines: [], exits: [{ ref: '1', at: { lat: 37.5, lng: 127.0003 } }, { ref: '2', at: { lat: 37.5, lng: 127.0 } }, { ref: '9', at: { lat: 37.6, lng: 127.0 } }],
    stations: indexStations([['가나', 37.5, 127.0], ['가나', 37.52, 127.2], ['다라', 37.5, 127.0]]),
    bbox: { south: 36, west: 126, north: 38, east: 128 },
  }
  it('같은 이름의 점이 여럿이면 힌트에 가장 가까운 것을 쓴다', () => {
    expect(findStation(d, '가나역', { lat: 37.521, lng: 127.19 }, null)).toEqual({ lat: 37.52, lng: 127.2 })
    expect(findStation(d, '없는역', { lat: 37.5, lng: 127 }, null)).toBeNull()
  })
  it('노선 선로 가까이 있는 점을 먼저 쓴다', () => {
    const g = buildGraph([[[127.19, 37.52], [127.21, 37.52]]])
    expect(findStation(d, '가나', { lat: 37.5, lng: 127.0 }, g)).toEqual({ lat: 37.52, lng: 127.2 })
  })
  it('거리 한도를 넘으면 null이다', () => {
    expect(findStation(d, '가나', { lat: 37.9, lng: 127.9 }, null, 1000)).toBeNull()
  })
  it('역 둘레 출구 가운데 목적지에 가까운 것을 고르고, 반경 밖은 보지 않는다', () => {
    expect(nearestExit(d, { lat: 37.5, lng: 127.0 }, { lat: 37.5, lng: 127.01 })?.ref).toBe('1')
    expect(nearestExit(d, { lat: 37.7, lng: 127.0 }, { lat: 37.7, lng: 127.0 })).toBeNull()
    expect(inCoverage(d, { lat: 37.5, lng: 127 })).toBe(true)
    expect(inCoverage(d, { lat: 35, lng: 127 })).toBe(false)
  })
})

const nearestNodeDistance = (g: ReturnType<typeof buildGraph>, p: { lat: number; lng: number }) => nearestNode(g, p).d

describe('저장소에 넣은 수도권 철도 데이터', () => {
  const data = loadRailData()
  it('읽히고 주요 노선, 역, 출구가 있다', () => {
    expect(data).not.toBeNull()
    expect(data!.lines.length).toBeGreaterThan(20)
    expect(data!.stations.size).toBeGreaterThan(300)
    expect(data!.exits.length).toBeGreaterThan(1000)
  })
  it('영종역에서 김포공항역까지 공항철도 선로를 따라 그린다', () => {
    const g = lineGraph(data!, '공항')!
    const a = findStation(data!, '영종역', { lat: 37.56, lng: 126.8 }, g, Infinity)!
    const b = findStation(data!, '김포공항역', a, g, Infinity)!
    const path = railBetween(g, a, b)!
    expect(path.length).toBeGreaterThan(10)
    expect(dist({ lng: path[0]![0], lat: path[0]![1] }, a)).toBeLessThan(300)
  })
  it('환승역은 노선마다 그 노선의 점을 고른다(선정릉은 9호선 쪽)', () => {
    const g9 = lineGraph(data!, '9호선')!
    const p = findStation(data!, '선정릉역', { lat: 37.51, lng: 127.04 }, g9, Infinity)!
    const from = findStation(data!, '신논현역', p, g9, Infinity)!
    expect(nearestNodeDistance(g9, p)).toBeLessThan(100) // 분당선 쪽 점(750m 밖)이 아니라 9호선 선로 위의 점
    expect(railBetween(g9, from, p)!.length).toBeGreaterThan(5)
  })
  it('노선 그래프는 노선마다 한 번만 만든다', () => {
    expect(lineGraph(data!, '2호선')).toBe(lineGraph(data!, '2호선지하철'))
    expect(lineGraph(data!, '없는노선선')).toBeNull()
  })
})
