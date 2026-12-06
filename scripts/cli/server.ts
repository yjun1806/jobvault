// 켜져 있는 jobvault 서버 확인과 끄기
import { join } from 'node:path'

export type Health = { app?: string; root?: string; clients?: number; pid?: number; version?: string }

export async function health(url: string): Promise<Health | null> {
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(800) })
    return (await res.json()) as Health
  } catch {
    return null
  }
}

// 이 저장소의 jobvault가 이 데이터 폴더로 켜져 있나. 다른 프로그램이나 다른 데이터 폴더면 other
export async function running(url: string, root: string): Promise<'jobvault' | 'other' | 'none'> {
  const h = await health(url)
  if (!h) return 'none'
  if (h.app !== 'jobvault') return 'other'
  const wanted = process.env.JOBVAULT_DATA ?? join(root, 'data')
  return h.root === wanted ? 'jobvault' : 'other'
}

// 끄고, 꺼질 때까지 기다린다(돌고 있던 조사는 서버가 「멈춤」으로 닫는다)
export async function stop(url: string): Promise<boolean> {
  const h = await health(url)
  if (!h?.pid || h.app !== 'jobvault') return false
  process.kill(h.pid, 'SIGTERM')
  const until = Date.now() + 10_000
  while (Date.now() < until) {
    if (!(await health(url))) return true
    await new Promise((r) => setTimeout(r, 200))
  }
  return false
}
