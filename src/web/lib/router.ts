// 주소 # 뒤로 화면을 고른다: #/jobs, #/jobs/J-0001, #/companies/soop-medi
import { useSyncExternalStore } from 'react'

export type Route = { page: string; id: string | null }

function parse(): Route {
  const [page = 'today', id = null] = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  return { page, id: id ? decodeURIComponent(id) : null }
}

let route = parse()
const listeners = new Set<() => void>()
window.addEventListener('hashchange', () => {
  route = parse()
  for (const l of listeners) l()
})

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => route,
  )
}

export const href = (page: string, id?: string | null) => (id ? `#/${page}/${encodeURIComponent(id)}` : `#/${page}`)
