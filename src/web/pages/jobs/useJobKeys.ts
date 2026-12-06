// 공고 목록의 키보드: j/k(선택이 없으면 위아래 화살표도)로 선택 이동, i 관심, l 보류, x 제외, u 분류 풀기
import { useEffect, useRef } from 'react'
import type { Job } from '../../lib/types.ts'
import type { PickFn } from '../../components/JobTriage.tsx'
import { href } from '../../lib/router.ts'
import { stepId } from '../../lib/triage.ts'

type Input = {
  shown: readonly Job[]
  selectedId: string | null
  jobs: Record<string, Job>
  pick: PickFn
  // 이유를 묻는 창이나 겹친 서랍이 열려 있으면 키를 받지 않는다
  blocked: boolean
}

export function useJobKeys(input: Input): void {
  const live = useRef(input)
  live.current = input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const L = live.current
      // 입력 칸에 포커스가 있거나 대화 상자가 떠 있으면 받지 않는다
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || L.blocked) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('.ui-dialog')) return
      const sel = L.selectedId ? L.jobs[L.selectedId] : undefined
      const step = e.key === 'j' || (!sel && e.key === 'ArrowDown') ? 1 : e.key === 'k' || (!sel && e.key === 'ArrowUp') ? -1 : null
      if (step) {
        e.preventDefault()
        const to = stepId(L.shown.map((j) => j.id), L.selectedId, step)
        if (to && to !== L.selectedId) window.location.hash = href('jobs', to)
        return
      }
      if (!sel) return
      const target = ({ i: 'interested', l: 'later', x: 'skipped' } as const)[e.key as 'i' | 'l' | 'x']
      if (target) {
        e.preventDefault()
        L.pick(sel, target, document.querySelector('.app-dhead [data-kind="skipped"]')?.getBoundingClientRect() ?? null)
      } else if (e.key === 'u' && sel.triage !== 'new') {
        e.preventDefault()
        L.pick(sel, sel.triage, null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
