// 고친 판(.agents/skills.local/<스킬>/)을 사람이 승인했는지 본다.
// 에이전트는 고친 판을 쓸 수 있지만, 그 코드를 돌리는 쪽(수집기, 출퇴근, 로그인 확인, 채용 사이트 확인)은
// 사람이 화면에서 승인한 판만 쓴다. 승인은 폴더 전체의 지문으로 남기므로, 승인 뒤에 한 글자라도 바뀌면 다시 승인해야 한다.
// 승인 기록은 저장소의 .cache/heal/approved.json 에 둔다. 에이전트가 쓸 수 없는 자리다(Claude Code는 쓰기 허용 밖, Codex는 쓰기 가능한 폴더 밖).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { parseFrontmatter, type SkillInfo } from '../core/skills.ts'

const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/

const approvalFile = z.object({
  approved: z.array(z.object({
    skill: z.string().regex(SKILL_NAME),
    sha: z.string().regex(/^[0-9a-f]{64}$/),
    approvedAt: z.string(),
  })),
})
export type Approval = z.infer<typeof approvalFile>['approved'][number]

const approvalsPath = (repoRoot: string) => join(repoRoot, '.cache', 'heal', 'approved.json')
const localDir = (repoRoot: string, skill: string) => join(repoRoot, '.agents', 'skills.local', skill)

// 지문에서 빼는 파일: heal.ts done 이 남기는 기록(heal.json)과 차이(*.patch). 돌아가는 코드가 아니다
const ignored = (rel: string) => rel === 'heal.json' || (!rel.includes('/') && rel.endsWith('.patch'))

// 바로 가기(심볼릭 링크)가 있으면 지문을 믿을 수 없다. 그런 폴더는 승인하지 않는다
class LinkFound extends Error {}

function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(dir).sort().flatMap((name) => {
    const rel = prefix ? `${prefix}/${name}` : name
    const st = lstatSync(join(dir, name))
    if (st.isSymbolicLink()) throw new LinkFound(rel)
    return st.isDirectory() ? listFiles(join(dir, name), rel) : [rel]
  })
}

function safeList(dir: string): string[] | null {
  try {
    return listFiles(dir)
  } catch {
    return null
  }
}

// 고친 판 폴더 전체의 지문. 스크립트끼리 ./lib.ts 처럼 서로 불러 쓰므로 파일 하나가 아니라 폴더를 본다
export function localSkillSha(repoRoot: string, skill: string): string | null {
  if (!SKILL_NAME.test(skill)) return null
  const dir = localDir(repoRoot, skill)
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink()) return null
  const files = safeList(dir)
  if (!files) return null
  const h = createHash('sha256')
  for (const rel of files.filter((f) => !ignored(f))) {
    h.update(rel).update('\0').update(readFileSync(join(dir, rel))).update('\0')
  }
  return h.digest('hex')
}

export function readApprovals(repoRoot: string): Approval[] {
  const p = approvalsPath(repoRoot)
  if (!existsSync(p)) return []
  try {
    const r = approvalFile.safeParse(JSON.parse(readFileSync(p, 'utf8')))
    return r.success ? r.data.approved : []
  } catch {
    return []
  }
}

export function isApproved(repoRoot: string, skill: string): boolean {
  const sha = localSkillSha(repoRoot, skill)
  if (!sha) return false
  return readApprovals(repoRoot).some((a) => a.skill === skill && a.sha === sha)
}

// 사람이 화면에서 누를 때만 부른다. 화면이 보여 준 지문(expectedSha)과 지금 폴더의 지문이 같을 때만 승인한다.
// 사람이 차이를 읽는 사이에 에이전트가 파일을 바꿨으면 승인하지 않는다
export class ApprovalMismatch extends Error {}
export function approveLocalSkill(repoRoot: string, skill: string, expectedSha: string): Approval {
  const sha = localSkillSha(repoRoot, skill)
  if (!sha) throw new ApprovalMismatch(`고친 판이 없거나 승인할 수 없는 파일(바로 가기)이 있습니다: ${skill}`)
  if (sha !== expectedSha) throw new ApprovalMismatch('보고 있던 뒤로 고친 판이 바뀌었습니다. 차이를 다시 보고 승인해 주세요')
  const entry: Approval = { skill, sha, approvedAt: new Date().toISOString() }
  const next = { approved: [...readApprovals(repoRoot).filter((a) => a.skill !== skill), entry] }
  const p = approvalsPath(repoRoot)
  mkdirSync(join(repoRoot, '.cache', 'heal'), { recursive: true })
  const tmp = `${p}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n')
  renameSync(tmp, p)
  return entry
}

// 승인을 거둔다(고친 판을 쓰지 않고 원본으로 돌아간다)
export function revokeLocalSkill(repoRoot: string, skill: string): void {
  const p = approvalsPath(repoRoot)
  if (!existsSync(p)) return
  const next = { approved: readApprovals(repoRoot).filter((a) => a.skill !== skill) }
  const tmp = `${p}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n')
  renameSync(tmp, p)
}

// 돌릴 스크립트 경로: 승인된 고친 판이 있으면 그것, 아니면 원본. 둘 다 없으면 null
// rel 은 스킬 폴더 기준 경로(scripts/detail.ts 등)
export function skillScript(repoRoot: string, skill: string, rel: string): string | null {
  if (!SKILL_NAME.test(skill) || rel.split(/[\\/]/).includes('..')) return null
  const local = join(localDir(repoRoot, skill), rel)
  if (existsSync(local) && isApproved(repoRoot, skill)) return local
  const orig = join(repoRoot, '.agents', 'skills', skill, rel)
  return existsSync(orig) ? orig : null
}

// 원본과 고친 판의 차이. 에이전트가 남긴 .patch 는 믿지 않고 서버가 직접 만든다(사람이 보고 승인하는 글이다)
export function localDiff(repoRoot: string, skill: string): string {
  if (!SKILL_NAME.test(skill)) return ''
  const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--', `.agents/skills/${skill}`, `.agents/skills.local/${skill}`], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  return (r.stdout ?? '').slice(0, 400_000)
}

// 화면에 보일 고친 판 목록: 승인 여부, 파일, 원본과의 차이
export type LocalOverride = { skill: string; sha: string | null; approved: boolean; approvedAt: string | null; changedSinceApproval: boolean; files: string[]; diff: string }

export function localOverrides(repoRoot: string): LocalOverride[] {
  const base = join(repoRoot, '.agents', 'skills.local')
  if (!existsSync(base)) return []
  const approvals = readApprovals(repoRoot)
  return readdirSync(base)
    .filter((d) => SKILL_NAME.test(d) && lstatSync(join(base, d)).isDirectory())
    .map((skill) => {
      const dir = join(base, skill)
      const sha = localSkillSha(repoRoot, skill)
      const prev = approvals.find((a) => a.skill === skill) ?? null
      const files = safeList(dir) ?? []
      return {
        skill,
        sha,
        approved: Boolean(prev && sha && prev.sha === sha),
        approvedAt: prev?.approvedAt ?? null,
        changedSinceApproval: Boolean(prev && sha && prev.sha !== sha),
        files: files.filter((f) => !ignored(f)),
        diff: localDiff(repoRoot, skill),
      }
    })
}

// 고친 판에 SKILL.md 가 있으면 스킬 목록(listSkills)이 그쪽을 읽는다. 승인 전에는 원본 SKILL.md 의 값(로그인 확인 스크립트, 사이트, 이름)을 쓴다
export function trustedSkill(repoRoot: string, skill: SkillInfo): SkillInfo | null {
  if (!skill.local || isApproved(repoRoot, skill.name)) return skill
  const dir = join(repoRoot, '.agents', 'skills', skill.name)
  const file = join(dir, 'SKILL.md')
  if (!existsSync(file)) return null
  const jv = (parseFrontmatter(readFileSync(file, 'utf8')).jobvault ?? {}) as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  return {
    ...skill,
    label: str(jv.label) ?? skill.name,
    site: str(jv.site),
    icon: Boolean(str(jv.site)?.startsWith('https://')) && jv.icon !== 'none',
    loginCheck: str(jv.loginCheck),
    local: false,
    dir,
  }
}

// 터미널에서 사람이 승인할 때(화면이 없을 때):
//   node src/server/healApproval.ts list                 고친 판과 지문, 원본과의 차이
//   node src/server/healApproval.ts approve <스킬> <지문>  list 가 보여 준 지문을 그대로 넣는다
//   node src/server/healApproval.ts revoke <스킬>
if (import.meta.main) {
  const [cmd, skill, sha] = process.argv.slice(2)
  const repoRoot = process.cwd()
  if (cmd === 'list') {
    for (const o of localOverrides(repoRoot)) {
      console.log(`# ${o.skill}  승인: ${o.approved ? '예' : '아니오'}  지문: ${o.sha ?? '(승인할 수 없음)'}`)
      console.log(o.diff || '(원본과 차이 없음)')
    }
  } else if (cmd === 'approve' && skill && sha) {
    console.log(JSON.stringify(approveLocalSkill(repoRoot, skill, sha)))
  } else if (cmd === 'revoke' && skill) {
    revokeLocalSkill(repoRoot, skill)
    console.log(JSON.stringify({ ok: true }))
  } else {
    console.error('node src/server/healApproval.ts list | approve <스킬> <지문> | revoke <스킬>')
    process.exit(1)
  }
}
