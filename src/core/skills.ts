// .agents/skills/ 의 스킬 목록을 읽는다. 화면의 조사 소스 목록과 에이전트 실행이 이 목록을 쓴다.
// 사용자가 고친 판(.agents/skills.local/<이름>/)이 있으면 그쪽이 이긴다.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

export type SkillKind = 'source' | 'company' | 'helper'

export type SkillInfo = {
  name: string
  description: string
  kind: SkillKind
  label: string
  summary: string // 화면에 보일 한 줄. 없으면 description
  icon: boolean // 사이트 아이콘을 받아 보일지(site 가 있고 icon: none 이 아니면)
  site: string | null
  needs: string[] // browser, login
  loginCheck: string | null // 스킬 폴더 기준 경로
  local: boolean // .agents/skills.local 판인지
  dir: string
}

// 앞머리(--- … ---)의 단순한 YAML만 읽는다: key: value, 두 칸 들여 쓴 하위 키, [a, b] 배열
export function parseFrontmatter(text: string): Record<string, unknown> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text)
  if (!m?.[1]) return {}
  const out: Record<string, unknown> = {}
  let parent: Record<string, unknown> | null = null
  for (const raw of m[1].split('\n')) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue
    const indented = /^\s{2,}/.test(raw)
    const line = raw.replace(/\s+#.*$/, '')
    const kv = /^\s*([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
    if (!kv?.[1]) continue
    const key = kv[1]
    const value = parseValue(kv[2] ?? '')
    if (!indented) {
      if (value === '') {
        parent = {}
        out[key] = parent
      } else {
        parent = null
        out[key] = value
      }
    } else if (parent) {
      parent[key] = value
    }
  }
  return out
}

function parseValue(v: string): unknown {
  const t = v.trim()
  if (t === '') return ''
  if (t.startsWith('[') && t.endsWith(']')) return t.slice(1, -1).split(',').map((x) => unquote(x.trim())).filter(Boolean)
  return unquote(t)
}

const unquote = (s: string) => s.replace(/^["'](.*)["']$/, '$1')

function readSkill(dir: string, local: boolean): SkillInfo | null {
  const file = join(dir, 'SKILL.md')
  if (!existsSync(file)) return null
  const fm = parseFrontmatter(readFileSync(file, 'utf8'))
  const jv = (fm.jobvault ?? {}) as Record<string, unknown>
  const name = String(fm.name ?? '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) return null
  const kind = (['source', 'company', 'helper'] as const).find((k) => k === jv.kind) ?? 'helper'
  return {
    name,
    description: String(fm.description ?? ''),
    kind,
    label: String(jv.label ?? name),
    summary: typeof jv.summary === 'string' && jv.summary ? jv.summary : String(fm.description ?? ''),
    site: typeof jv.site === 'string' && jv.site ? jv.site : null,
    icon: typeof jv.site === 'string' && /^https:\/\//.test(jv.site) && jv.icon !== 'none',
    needs: Array.isArray(jv.needs) ? jv.needs.map(String) : [],
    loginCheck: typeof jv.loginCheck === 'string' && jv.loginCheck ? jv.loginCheck : null,
    local,
    dir,
  }
}

export function listSkills(repoRoot: string): SkillInfo[] {
  const byName = new Map<string, SkillInfo>()
  for (const [base, local] of [[join(repoRoot, '.agents', 'skills'), false], [join(repoRoot, '.agents', 'skills.local'), true]] as const) {
    if (!existsSync(base)) continue
    for (const n of readdirSync(base)) {
      const dir = join(base, n)
      if (!statSync(dir).isDirectory()) continue
      const info = readSkill(dir, local)
      if (info) byName.set(info.name, info) // local이 나중에 와서 덮는다
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}
