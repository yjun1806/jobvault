// 출퇴근 경로 계산에 쓰는 순수 함수 모음. 네트워크도 파일도 쓰지 않는다.

export type LngLat = { lat: number; lng: number }
export type Pt = [number, number] // [경도, 위도]

export function dist(a: LngLat, b: LngLat): number {
  const R = 6371000, rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
export const ll = (p: Pt): LngLat => ({ lng: p[0], lat: p[1] })
export const round5 = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5] as Pt)

// 더글라스-포이커로 점을 줄인다(허용 오차 m). 양 끝점은 남는다
export function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts
  const off = (p: Pt, a: Pt, b: Pt) => {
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

// ---------------------------------------------------------------- 선로 그래프와 최단 경로
export type Graph = { pos: Map<string, Pt>; adj: Map<string, { to: string; w: number }[]> }

const keyOf = (p: Pt) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`

// 선로 조각(점 목록)들을 점마다 이웃을 가진 그래프로 묶는다. 같은 좌표의 점은 한 점이다.
// 저장된 조각은 점을 줄여 두어 한 변이 1km를 넘기도 한다. 가까운 점을 찾을 수 있게 100m가 넘는 변에는 중간 점을 끼운다
export function densify(a: Pt, b: Pt, step = 100): Pt[] {
  const d = dist(ll(a), ll(b))
  const n = Math.floor(d / step)
  if (n < 1) return [a, b]
  return [a, ...Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * (i + 1)) / (n + 1), a[1] + ((b[1] - a[1]) * (i + 1)) / (n + 1)] as Pt), b]
}

export function buildGraph(ways: Pt[][]): Graph {
  const pos = new Map<string, Pt>()
  const adj = new Map<string, { to: string; w: number }[]>()
  const link = (u: string, v: string, w: number) => {
    const list = adj.get(u)
    if (list) list.push({ to: v, w })
    else adj.set(u, [{ to: v, w }])
  }
  for (const way of ways) {
    for (let i = 0; i < way.length; i++) {
      const p = way[i]!
      pos.set(keyOf(p), p)
      if (i === 0) continue
      const pieces = densify(way[i - 1]!, p)
      for (let j = 1; j < pieces.length; j++) {
        const u = pieces[j - 1]!, v = pieces[j]!
        const ku = keyOf(u), kv = keyOf(v)
        if (ku === kv) continue
        pos.set(ku, pos.get(ku) ?? u)
        pos.set(kv, pos.get(kv) ?? v)
        const w = dist(ll(u), ll(v))
        link(ku, kv, w)
        link(kv, ku, w)
      }
    }
  }
  return { pos, adj }
}

export function nearestNode(g: Graph, t: LngLat): { k: string; d: number } {
  let best = '', bd = Infinity
  for (const [k, p] of g.pos) { const d = dist(t, ll(p)); if (d < bd) { bd = d; best = k } }
  return { k: best, d: bd }
}

// 이진 힙(최소 힙). 다익스트라의 대기열로 쓴다
export class MinHeap {
  private items: { k: string; d: number }[] = []
  get size() { return this.items.length }
  push(k: string, d: number) {
    const a = this.items
    a.push({ k, d })
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p]!.d <= a[i]!.d) break
      ;[a[p], a[i]] = [a[i]!, a[p]!]
      i = p
    }
  }
  pop(): { k: string; d: number } | undefined {
    const a = this.items
    if (a.length === 0) return undefined
    const top = a[0]!
    const last = a.pop()!
    if (a.length > 0) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = i * 2 + 1, r = l + 1
        let m = i
        if (l < a.length && a[l]!.d < a[m]!.d) m = l
        if (r < a.length && a[r]!.d < a[m]!.d) m = r
        if (m === i) break
        ;[a[m], a[i]] = [a[i]!, a[m]!]
        i = m
      }
    }
    return top
  }
}

// 출발 점에서 모든 점까지의 최단 거리와 직전 점
export function dijkstra(g: Graph, start: string): { dist: Map<string, number>; prev: Map<string, string> } {
  const d = new Map<string, number>([[start, 0]])
  const prev = new Map<string, string>()
  const heap = new MinHeap()
  heap.push(start, 0)
  for (let cur = heap.pop(); cur; cur = heap.pop()) {
    if (cur.d > (d.get(cur.k) ?? Infinity)) continue // 더 짧은 길이 이미 확정됐다
    for (const { to, w } of g.adj.get(cur.k) ?? []) {
      const nd = cur.d + w
      if (nd < (d.get(to) ?? Infinity)) { d.set(to, nd); prev.set(to, cur.k); heap.push(to, nd) }
    }
  }
  return { dist: d, prev }
}

// 타는 점에서 내리는 점까지 선로를 따라간 점 목록. 방향마다 선로가 따로 그려진 노선이 있어 내리는 역에 가장 가까운 점이
// 닿지 않을 수 있다. 그래서 끝까지 퍼진 뒤 닿은 점 가운데 내리는 역에 가장 가까운 점에서 멈춘다. 역 근처에 선로가 없으면 null
export function railBetween(g: Graph, a: LngLat, b: LngLat, maxGap = 600): Pt[] | null {
  if (g.pos.size === 0) return null
  const s = nearestNode(g, a), t = nearestNode(g, b)
  if (s.d > maxGap || t.d > maxGap) return null
  const { dist: dm, prev } = dijkstra(g, s.k)
  let end = '', endD = Infinity
  for (const k of dm.keys()) { const d = dist(b, ll(g.pos.get(k)!)); if (d < endD) { endD = d; end = k } }
  if (endD > maxGap) return null
  const path: Pt[] = []
  for (let k: string | undefined = end; k; k = prev.get(k)) path.push(g.pos.get(k)!)
  return path.reverse()
}

// ---------------------------------------------------------------- 노선 이름
// 네이버 노선 이름(2호선, 신분당, 수인분당, 경의중앙, 공항)을 OSM 노선 이름(서울 지하철 2호선, 신분당선, 수인·분당선, 인천국제공항철도 일반열차)에 맞추는 정규식
export function lineRegex(line: string): string {
  const core = line.replace(/지하철$/, '').replace(/선$/, '').trim()
  if (core === '공항') return '공항철도' // 「인천국제공항 셔틀트레인」이 섞이지 않게
  if (/^\d+호$/.test(core)) return `^(서울 지하철|수도권 전철) ?${core.replace('호', '')}호선` // 인천 1호선이 섞이지 않게
  return [...core].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.?')
}

// 선로 캐시와 저장 데이터를 찾는 열쇠. 노선 이름이 같으면 회사가 달라도 같은 열쇠다
export function lineCacheKey(line: string): string {
  return `rail-line:${lineRegex(line)}`
}

// ---------------------------------------------------------------- 네이버 지도 위치 값
// 위치 값 = (경도나 위도 × 1천만 + 20억)을 62진수(0-9, a-z, A-Z)로 적은 것
const ALPHA = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const unbase = (t: string) => [...t].reduce((n, ch) => n * 62 + ALPHA.indexOf(ch), 0)
const base = (n: number) => { let s = ''; for (let v = n; v > 0; v = Math.floor(v / 62)) s = ALPHA[v % 62]! + s; return s || '0' }

export function tokenToCoords(token: string | undefined): LngLat | null {
  const [x, y] = (token ?? '').split(',')
  if (!x || !y || !/^[0-9a-zA-Z]+$/.test(x + y)) return null
  const lng = (unbase(x) - 2e9) / 1e7
  const lat = (unbase(y) - 2e9) / 1e7
  return lat > 30 && lat < 45 && lng > 120 && lng < 135 ? { lat, lng } : null
}

// 좌표와 이름으로 길찾기 주소의 위치 값을 만든다: "경도값,위도값,이름,,ADDRESS_POI"
export function coordsToToken(c: LngLat, label: string): string {
  // 이름 칸에 쉼표나 빗금이 있으면 위치 값이 깨지므로 공백으로 바꾼다
  return [base(Math.round(c.lng * 1e7 + 2e9)), base(Math.round(c.lat * 1e7 + 2e9)), label.replace(/[,/]/g, ' ').trim(), '', 'ADDRESS_POI'].join(',')
}

// 길찾기 주소 안에서는 이름 칸만 주소 부호로 바꾼다
export const encodeToken = (t: string): string => {
  const p = t.split(',')
  return [p[0], p[1], encodeURIComponent(p[2] || ''), p[3] || '', p[4] || ''].join(',')
}

export function directionsUrl(fromToken: string, toToken: string, mode: 'transit' | 'car'): string {
  return `https://map.naver.com/p/directions/${encodeToken(fromToken)}/${encodeToken(toToken)}/-/${mode}`
}
