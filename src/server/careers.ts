// 회사 채용 사이트 더하기: 입력 하나(회사 이름 또는 채용 페이지 주소)를 해석하고, 주소면 열린 공고 수를 바로 확인한다
import { spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as ops from '../core/ops.ts'
import { skillScript } from './healApproval.ts'
import { abs, readJson } from '../core/store.ts'

export type CareerInput = { name: string; careersUrl: string | null; companyId: string | null }

// 주소에서 회사 이름 후보를 뽑는다: greenhouse.io/<회사>, lever.co/<회사>, <회사>.career.greetinghr.com, careers.<회사>.com
function nameFromUrl(u: URL): string {
  const path = u.pathname.split('/').filter(Boolean)
  if (/greenhouse\.io$/.test(u.hostname) || /lever\.co$/.test(u.hostname)) return path[0] ?? u.hostname
  const greet = /^([^.]+)\.career\.greetinghr\.com$/.exec(u.hostname)
  if (greet) return greet[1]!
  const parts = u.hostname.replace(/^www\./, '').split('.').filter((p) => !['careers', 'career', 'recruit', 'jobs', 'job', 'team', 'about'].includes(p))
  return parts[0] ?? u.hostname
}

// jobvault에 이미 있는 회사와 이름이 같으면 그 회사에 잇는다
function matchCompany(root: string, name: string): { id: string; name: string } | null {
  const dir = abs(root, 'companies')
  if (!existsSync(dir)) return null
  const norm = (x: string) => x.toLowerCase().replace(/[\s()㈜(주)]/g, '')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const c = readJson(join(dir, f)) as { id: string; name: string; aliases?: string[] }
    if ([c.name, ...(c.aliases ?? []), c.id].some((n) => norm(n) === norm(name))) return { id: c.id, name: c.name }
  }
  return null
}

export function parseCareerInput(root: string, raw: string): CareerInput {
  const text = raw.trim()
  if (/^https?:\/\//i.test(text)) {
    const u = new URL(text)
    const guess = nameFromUrl(u)
    const co = matchCompany(root, guess)
    return { name: co?.name ?? guess, careersUrl: u.toString(), companyId: co?.id ?? null }
  }
  const co = matchCompany(root, text)
  return { name: co?.name ?? text, careersUrl: null, companyId: co?.id ?? null }
}

// 채용 페이지 목록을 한 번 읽어 열린 공고 수를 남긴다(뒤에서 돈다. 화면은 파일이 바뀌면 다시 그린다)
export function checkCareerSite(root: string, repoRoot: string, name: string, url: string) {
  // 고친 판은 사람이 승인했을 때만 쓴다(healApproval.ts)
  const script = skillScript(repoRoot, 'source-career-pages', 'scripts/career-list.ts')
  if (!script) {
    try { ops.updateWatch(root, name, { openCount: null, checkError: '채용 페이지 확인 스크립트가 없습니다', checked: true }, 'system') } catch { /* 그사이 지웠으면 그냥 둔다 */ }
    return
  }
  const child = spawn(process.execPath, [script, '--url', url, '--limit', '500'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] })
  let out = ''
  child.stdout.on('data', (d: Buffer) => { out += d.toString() })
  const timer = setTimeout(() => child.kill('SIGTERM'), 3 * 60_000)
  child.on('close', () => {
    clearTimeout(timer)
    const last = out.trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? ''
    let r: { ok?: boolean; total?: number; message?: string } = {}
    try { r = JSON.parse(last) } catch { r = { ok: false, message: '목록을 읽지 못했습니다' } }
    try {
      ops.updateWatch(root, name, r.ok ? { openCount: Number(r.total ?? 0), checkError: null, checked: true } : { openCount: null, checkError: String(r.message ?? '목록을 읽지 못했습니다').slice(0, 200), checked: true }, 'system')
    } catch { /* 그사이 지웠으면 그냥 둔다 */ }
  })
}
