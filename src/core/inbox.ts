// 수집기가 읽어 둔 공고 상세의 대기열(data/inbox/<스킬>-<공고 번호>.json).
// 실행과 묶지 않는다. 실행이 실패하거나 멈춰도 남아 있다가, 에이전트가 jv job add(더함)나 jv seen add(뺌)로 판단하면 지워진다
import { existsSync, readdirSync, rmSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { abs, readJson } from './store.ts'
import { normalizeUrl } from './normalize.ts'

export type InboxItem = { file: string; skill: string; site: string; url: string; title: string; collectedAt: string }

export function inboxDir(root: string): string {
  return abs(root, 'inbox')
}

export function listInbox(root: string): InboxItem[] {
  const dir = inboxDir(root)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && statSync(join(dir, f)).isFile())
    .map((f) => {
      const d = readJson(join(dir, f)) as { skill?: string; site?: string; collectedAt?: string; listItem?: { url?: string; title?: string }; detail?: { title?: string } }
      return { file: `inbox/${f}`, skill: d.skill ?? '', site: d.site ?? '', url: d.listItem?.url ?? '', title: d.detail?.title ?? d.listItem?.title ?? '', collectedAt: d.collectedAt ?? '' }
    })
    .filter((x) => x.url)
}

export function inboxKeys(root: string): Set<string> {
  return new Set(listInbox(root).map((x) => normalizeUrl(x.url)))
}

export function writeInbox(root: string, name: string, body: unknown): string {
  mkdirSync(inboxDir(root), { recursive: true })
  writeFileSync(join(inboxDir(root), name), JSON.stringify(body, null, 2) + '\n')
  return `inbox/${name}`
}

// 대기열에 수집기가 읽어 둔 상세(공고를 더할 때 첫 지문을 남기려고 쓴다)
export function inboxDetail(root: string, url: string): { detail: Record<string, unknown>; collectedAt: string } | null {
  const key = normalizeUrl(url)
  const it = listInbox(root).find((x) => normalizeUrl(x.url) === key)
  if (!it) return null
  const d = readJson(abs(root, it.file)) as { detail?: Record<string, unknown> | null; collectedAt?: string }
  return d.detail && d.detail.ok !== false ? { detail: d.detail, collectedAt: d.collectedAt ?? '' } : null
}

// 판단이 끝난 공고를 대기열에서 지운다(같은 주소면 꼴이 달라도)
export function removeFromInbox(root: string, url: string): void {
  const key = normalizeUrl(url)
  for (const it of listInbox(root)) if (normalizeUrl(it.url) === key) rmSync(abs(root, it.file), { force: true })
}

// 예전 판(실행마다 폴더를 만들던 때)의 남은 폴더를 지운다
export function removeLegacyInboxDirs(root: string): void {
  const dir = inboxDir(root)
  if (!existsSync(dir)) return
  for (const f of readdirSync(dir)) if (/^RUN-/.test(f) && statSync(join(dir, f)).isDirectory()) rmSync(join(dir, f), { recursive: true, force: true })
}
