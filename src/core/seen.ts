// 공고 찾기에서 이미 본 공고를 거른다. 에이전트가 지시문을 빼먹어도 상세를 다시 열지 않도록 코드로 한다.
// 「본 공고」는 둘이다: jobvault에 이미 있는 공고(jobs/), 보고 뺀 공고(seen.jsonl, 조건이 안 맞거나 마감)
import { z } from 'zod'
import * as s from '../shared/schema/index.ts'
import { withLock, nowIso } from './store.ts'
import { normalizeUrl } from './normalize.ts'
import { currentPrefsKey } from './prefsKey.ts'
import { inboxKeys, removeFromInbox } from './inbox.ts'
import { loadJobs, ValidationError } from './ops.ts'
import { readSeenItems, appendSeenItems, rewriteSeen, migrateLegacySeen } from './seenStore.ts'

// 뺀 공고를 다시 보는 기간. 공고 내용이나 내 조건이 바뀔 수 있어서다
export const SEEN_DAYS = 30

export type Known = { url: string; why: 'in-jobvault' | 'queued' | 'mismatch' | 'closed'; id?: string; note?: string }

// 같은 주소는 뒤 줄이 이긴다
function latestByKey(items: s.SeenItem[]): Map<string, s.SeenItem> {
  const m = new Map<string, s.SeenItem>()
  for (const it of items) { m.delete(it.key); m.set(it.key, it) }
  return m
}

// 아직 유효한 「뺀 공고」인가: 검색에 쓰는 찾는 조건이 같고, 30일 안에 뺀 것
function stillValid(item: s.SeenItem, currentPrefsAt: string | null, now = Date.now()): boolean {
  if (item.prefsKey !== currentPrefsAt) return false
  return now - Date.parse(item.at) < SEEN_DAYS * 24 * 60 * 60 * 1000
}

const listItem = z.object({ url: z.string().min(1) }).catchall(z.unknown())

// 목록에서 읽은 공고들을 「새로 볼 것」과 「이미 본 것」으로 나눈다. 순서는 그대로 둔다
export function filterSeen<T extends { url: string }>(root: string, items: T[]): { fresh: T[]; known: Known[] } {
  for (const it of items) {
    const r = listItem.safeParse(it)
    if (!r.success) throw new ValidationError('목록', [{ path: 'url', message: '공고마다 url이 있어야 합니다' }])
  }
  const jobs = loadJobs(root)
  const byKey = new Map<string, string>()
  for (const j of jobs) for (const src of j.sources) byKey.set(normalizeUrl(src.url), j.mergedInto ?? j.id)
  const cur = currentPrefsKey(root)
  const skipped = new Map([...latestByKey(readSeenItems(root).items)].filter(([, i]) => stillValid(i, cur)))

  const queued = inboxKeys(root)
  const fresh: T[] = []
  const known: Known[] = []
  const inBatch = new Set<string>()
  for (const it of items) {
    const key = normalizeUrl(it.url)
    if (inBatch.has(key)) continue // 한 목록 안에서 같은 공고가 두 번 나오면 한 번만
    inBatch.add(key)
    const id = byKey.get(key)
    if (id) { known.push({ url: it.url, why: 'in-jobvault', id }); continue }
    if (queued.has(key)) { known.push({ url: it.url, why: 'queued' }); continue } // 읽어 두고 아직 판단 안 한 것
    const sk = skipped.get(key)
    if (sk) { known.push({ url: it.url, why: sk.reason, note: sk.note }); continue }
    fresh.push(it)
  }
  return { fresh, known }
}

export const seenInput = z.array(z.strictObject({
  url: s.webUrl,
  skill: s.skillName,
  title: z.string().default(''),
  reason: z.enum(['mismatch', 'closed']),
  note: z.string().default(''),
}))

// 보고 뺀 공고를 남긴다. 한 줄씩 덧붙이고, 같은 주소는 뒤 줄이 이긴다.
// 지난 줄(같은 주소의 옛 줄, 기간이 지났거나 예전 조건으로 뺀 것)이 남길 것보다 많아지면 한 번에 정리한다
export function addSeen(root: string, input: unknown, by: string): { added: number; kept: number } {
  const r = seenInput.safeParse(input)
  if (!r.success) throw new ValidationError('뺀 공고', r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })))
  return withLock(root, () => {
    migrateLegacySeen(root)
    const t = nowIso()
    const cur = currentPrefsKey(root)
    const fresh: s.SeenItem[] = r.data.map((it) => ({ key: normalizeUrl(it.url), url: it.url, skill: it.skill, title: it.title, reason: it.reason, note: it.note, at: t, prefsKey: cur, by }))
    for (const it of fresh) {
      const v = s.seenItem.safeParse(it)
      if (!v.success) throw new ValidationError('seen.jsonl', v.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })))
    }
    const { items: prev, bad } = readSeenItems(root)
    const all = [...prev, ...fresh]
    const live = [...latestByKey(all).values()].filter((i) => stillValid(i, cur))
    const kept = live.length - new Set(fresh.map((f) => f.key)).size
    if (bad.length > 0 || all.length > 200 && all.length > live.length * 2) rewriteSeen(root, live)
    else appendSeenItems(root, fresh)
    for (const it of r.data) removeFromInbox(root, it.url)
    return { added: r.data.length, kept }
  })
}
