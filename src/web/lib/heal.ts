// 에이전트가 고친 스킬 판의 목록. 화면 여러 곳(조사 설정, 왼쪽 메뉴 배지)이 하나를 나눠 쓴다
import { useEffect, useSyncExternalStore } from 'react'
import { api, type HealOverride } from './api.ts'

let current: HealOverride[] = []
const listeners = new Set<() => void>()

export async function refreshHeal(): Promise<void> {
  try {
    const next = await api.healOverrides()
    if (JSON.stringify(next) === JSON.stringify(current)) return
    current = next
    for (const l of listeners) l()
  } catch { /* 못 읽으면 직전 목록을 둔다 */ }
}

const POLL_MS = 30_000

export function useHealOverrides(): HealOverride[] {
  useEffect(() => {
    void refreshHeal()
    const t = setInterval(() => void refreshHeal(), POLL_MS)
    const onFocus = () => void refreshHeal()
    window.addEventListener('focus', onFocus)
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [])
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => current)
}

// 승인을 기다리는 고친 판 수: 아직 승인 전이거나, 승인한 뒤에 바뀐 것
export const pendingHeal = (list: readonly HealOverride[]): number => list.filter((o) => !o.approved).length

// diff 한 줄의 종류(추가, 삭제, 구역 머리, 머리말, 그대로)
export type DiffKind = 'add' | 'del' | 'hunk' | 'meta' | 'ctx'
export function diffLines(diff: string): { kind: DiffKind; text: string }[] {
  return diff.split('\n').filter((l, i, a) => !(i === a.length - 1 && l === '')).map((text) => {
    const kind: DiffKind = /^(diff --git|index |--- |\+\+\+ |new file|deleted file|similarity|rename|old mode|new mode)/.test(text) ? 'meta'
      : text.startsWith('@@') ? 'hunk' : text.startsWith('+') ? 'add' : text.startsWith('-') ? 'del' : 'ctx'
    return { kind, text }
  })
}
