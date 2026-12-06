// 보고 뺀 공고 기록(data/seen.jsonl)을 읽고 쓴다. 한 줄에 하나, 덧붙이기만 하고 가끔 한 번에 정리한다.
// 예전 판의 seen.json 이 있으면 처음 읽을 때 옮긴다
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import * as s from '../shared/schema/index.ts'
import { abs, readJson } from './store.ts'

export const SEEN_FILE = 'seen.jsonl'
const LEGACY_FILE = 'seen.json'

const line = (it: s.SeenItem) => JSON.stringify(it) + '\n'

// 쓰기 잠금 안에서 부른다
export function migrateLegacySeen(root: string): void {
  const legacy = abs(root, LEGACY_FILE)
  if (!existsSync(legacy)) return
  const target = abs(root, SEEN_FILE)
  if (!existsSync(target)) {
    let items: s.SeenItem[] = []
    try {
      const doc = s.legacySeenLog.safeParse(readJson(legacy))
      if (doc.success) items = doc.data.items.flatMap((x) => { const r = s.seenItem.safeParse(x); return r.success ? [r.data] : [] })
    } catch { /* 깨진 예전 파일은 옮길 것이 없다 */ }
    writeLines(target, items)
  }
  rmSync(legacy, { force: true })
}

function writeLines(path: string, items: s.SeenItem[]): void {
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, items.map(line).join(''))
  renameSync(tmp, path)
}

// 줄 순서대로 읽는다. 깨진 줄은 건너뛴다(중간에 꺼져 반쯤 쓴 마지막 줄 등)
export function readSeenItems(root: string): { items: s.SeenItem[]; bad: number[] } {
  const path = abs(root, SEEN_FILE)
  if (!existsSync(path)) {
    // 예전 판만 있으면 옮기기 전에도 읽을 수 있게 한다(읽기는 잠그지 않는다)
    const legacy = abs(root, LEGACY_FILE)
    if (!existsSync(legacy)) return { items: [], bad: [] }
    try {
      const doc = s.legacySeenLog.safeParse(readJson(legacy))
      return { items: doc.success ? doc.data.items.flatMap((x) => { const r = s.seenItem.safeParse(x); return r.success ? [r.data] : [] }) : [], bad: [] }
    } catch {
      return { items: [], bad: [] }
    }
  }
  const items: s.SeenItem[] = []
  const bad: number[] = []
  readFileSync(path, 'utf8').split('\n').forEach((raw, i) => {
    if (!raw.trim()) return
    try {
      const r = s.seenItem.safeParse(JSON.parse(raw))
      if (r.success) items.push(r.data)
      else bad.push(i + 1)
    } catch {
      bad.push(i + 1)
    }
  })
  return { items, bad }
}

// 쓰기 잠금 안에서 부른다
export function appendSeenItems(root: string, items: s.SeenItem[]): void {
  if (items.length === 0) return
  appendFileSync(abs(root, SEEN_FILE), items.map(line).join(''))
}

// 쓰기 잠금 안에서 부른다. 남길 것만으로 파일을 다시 쓴다
export function rewriteSeen(root: string, items: s.SeenItem[]): void {
  writeLines(abs(root, SEEN_FILE), items)
}
