// 서버의 상태를 받아 오고, 실시간 알림(SSE)으로 바뀐 것만 고친다
import { useEffect, useSyncExternalStore } from 'react'
import type { Change, VaultState } from './types.ts'

type Store = {
  state: VaultState | null
  error: string | null
  live: boolean
  changes: Change[]
  fresh: Record<string, number> // "jobs/J-0001" → 바뀐 시각. 잠깐 강조한다
}

let current: Store = { state: null, error: null, live: false, changes: [], fresh: {} }
const listeners = new Set<() => void>()

function set(next: Partial<Store>) {
  current = { ...current, ...next }
  for (const l of listeners) l()
}

const COLLECTIONS = ['jobs', 'companies', 'applications', 'runs', 'resumes', 'singles'] as const
type CollectionName = (typeof COLLECTIONS)[number]
const isCollection = (c: string): c is CollectionName => (COLLECTIONS as readonly string[]).includes(c)

async function load() {
  try {
    const res = await fetch('/api/state')
    if (!res.ok) throw new Error(`서버가 ${res.status}로 답했습니다`)
    set({ state: (await res.json()) as VaultState, error: null })
  } catch (e) {
    set({ error: `데이터를 불러오지 못했습니다. jobvault가 켜져 있는지 확인해 주세요. (${(e as Error).message})` })
  }
}

function apply(kind: 'upsert' | 'remove', collection: string, id: string, doc?: unknown) {
  const st = current.state
  if (!st || !isCollection(collection)) return
  const bucket = { ...(st[collection] as Record<string, unknown>) }
  const created = !(id in bucket)
  if (kind === 'remove') delete bucket[id]
  else bucket[id] = doc
  const by = doc && typeof doc === 'object' && 'updatedBy' in doc ? String((doc as { updatedBy: unknown }).updatedBy) : null
  const key = `${collection}/${id}`
  set({
    state: { ...st, [collection]: bucket },
    changes: [{ at: Date.now(), collection, id, kind, by, created }, ...current.changes].slice(0, 50),
    fresh: { ...current.fresh, [key]: Date.now() },
  })
}

let started = false
function start() {
  if (started) return
  started = true
  void load()
  let boot: string | null = null
  const connect = () => {
    const es = new EventSource('/api/events')
    es.addEventListener('hello', (ev) => {
      const b = (JSON.parse((ev as MessageEvent).data) as { boot?: string }).boot ?? null
      // 서버가 새로 켜졌으면 화면 코드도 바뀌었을 수 있으니 통째로 새로 읽는다
      if (boot && b && b !== boot) {
        window.location.reload()
        return
      }
      boot = b
      set({ live: true })
      void load() // 끊겼다 다시 붙으면 그사이 바뀐 것을 받는다
    })
    es.addEventListener('upsert', (ev) => {
      const e = JSON.parse((ev as MessageEvent).data) as { collection: string; id: string; doc: unknown }
      apply('upsert', e.collection, e.id, e.doc)
    })
    es.addEventListener('remove', (ev) => {
      const e = JSON.parse((ev as MessageEvent).data) as { collection: string; id: string }
      apply('remove', e.collection, e.id)
    })
    es.addEventListener('issues', (ev) => {
      const e = JSON.parse((ev as MessageEvent).data) as { issues: VaultState['issues'] }
      if (current.state) set({ state: { ...current.state, issues: e.issues } })
    })
    es.onerror = () => {
      set({ live: false })
      // 브라우저가 스스로 다시 붙는다(뒤에 숨은 탭에서도). 아주 끊긴 경우에만 새로 연다
      if (es.readyState === EventSource.CLOSED) setTimeout(connect, 1000)
    }
  }
  connect()
}

export function useVault(): Store {
  useEffect(start, [])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

export const FRESH_MS = 8000
export function isFresh(store: Store, key: string, now = Date.now()): boolean {
  const t = store.fresh[key]
  return t !== undefined && now - t < FRESH_MS
}
