// 조사 사이트의 아이콘(파비콘). 스킬 폴더의 icon.<확장자>(저장소에 들어 있음)를 먼저 쓰고,
// 없으면(새로 더한 스킬) 처음 한 번 사이트에서 받아 .cache/icons 에 두고 쓴다(.cache 는 git에 올리지 않는다)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TYPES: Record<string, string> = { png: 'image/png', ico: 'image/x-icon', svg: 'image/svg+xml', jpg: 'image/jpeg', webp: 'image/webp' }
const MAX_BYTES = 256 * 1024
const failed = new Map<string, number>() // 실패한 사이트는 한 시간 동안 다시 받지 않는다

function extOf(type: string, url: string): string | null {
  const t = type.split(';')[0]!.trim().toLowerCase()
  const byType = Object.entries(TYPES).find(([, v]) => v === t || (t === 'image/vnd.microsoft.icon' && v === 'image/x-icon'))
  if (byType) return byType[0]
  const m = /\.(png|ico|svg|jpe?g|webp)(\?|$)/i.exec(url)
  return m ? m[1]!.toLowerCase().replace('jpeg', 'jpg') : null
}

// 첫 화면 HTML에서 아이콘 주소 후보를 큰 것부터 고른다
function candidates(html: string, base: string): string[] {
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0])
  const pick = (re: RegExp) => links.filter((l) => re.test(l)).map((l) => /href\s*=\s*["']([^"']+)["']/i.exec(l)?.[1]).filter((h): h is string => Boolean(h))
  const hrefs = [...pick(/rel\s*=\s*["'][^"']*apple-touch-icon/i), ...pick(/rel\s*=\s*["'](?:shortcut )?icon["']/i)]
  const out = hrefs.map((h) => { try { return new URL(h, base).href } catch { return null } }).filter((h): h is string => Boolean(h) && /^https:\/\//.test(h!))
  out.push(new URL('/favicon.ico', base).href)
  return [...new Set(out)]
}

async function download(url: string): Promise<{ body: Buffer; ext: string } | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 jobvault-local' } })
    if (!res.ok) return null
    const ext = extOf(res.headers.get('content-type') ?? '', url)
    if (!ext || ext === 'svg') return null // svg 는 그 안의 스크립트 걱정이 있어 쓰지 않는다
    const body = Buffer.from(await res.arrayBuffer())
    if (body.length === 0 || body.length > MAX_BYTES) return null
    return { body, ext }
  } catch {
    return null
  }
}

export async function siteIcon(repoRoot: string, name: string, site: string): Promise<{ body: Buffer; type: string } | null> {
  if (!/^[a-z0-9-]+$/.test(name) || !/^https:\/\//.test(site)) return null
  const bundled = join(repoRoot, '.agents', 'skills', name)
  for (const ext of Object.keys(TYPES).filter((e) => e !== 'svg')) {
    const file = join(bundled, `icon.${ext}`)
    if (existsSync(file)) return { body: readFileSync(file), type: TYPES[ext]! }
  }
  const dir = join(repoRoot, '.cache', 'icons')
  for (const ext of Object.keys(TYPES)) {
    const file = join(dir, `${name}.${ext}`)
    if (existsSync(file)) return { body: readFileSync(file), type: TYPES[ext]! }
  }
  if (Date.now() - (failed.get(name) ?? 0) < 60 * 60_000) return null
  const home = new URL(site).origin + '/'
  let html = ''
  try {
    const res = await fetch(home, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0 jobvault-local' } })
    if (res.ok) html = (await res.text()).slice(0, 200_000)
  } catch { /* 첫 화면을 못 읽으면 /favicon.ico 만 해 본다 */ }
  for (const url of candidates(html, home)) {
    const got = await download(url)
    if (got) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, `${name}.${got.ext}`), got.body)
      return { body: got.body, type: TYPES[got.ext]! }
    }
  }
  failed.set(name, Date.now())
  return null
}
