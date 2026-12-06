// 오토힐링(auto-heal 스킬)의 기록. 스크립트 실패를 모으고, 고친 판(.agents/skills.local/)의 상태를 본다.
// - 실패 기록: .cache/heal/failures.jsonl (git에 올라가지 않는다). 수집기, 공고 최신화, 출퇴근이 실패할 때 한 줄씩 쓴다
// - 고친 판 기록: .agents/skills.local/<스킬>/heal.json. 고칠 때 원본 파일의 지문을 남겨, 나중에 원본이 바뀌었는지 안다
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export type HealFailure = {
  at: string
  skill: string // source-wanted, commute 등
  script: string // detail.ts, list.ts, naver-route.ts
  kind: 'failed' | 'degraded' // failed: 스크립트가 실패를 냈다. degraded: 성공했지만 핵심 칸이 비었다
  step: string
  message: string
  input: string | null // 다시 돌려 볼 입력(공고 주소, 도착지 등)
  runId: string | null
  local: boolean // 고친 판으로 돌다 실패했는지
}

export type HealRecord = {
  file: string // scripts/ 아래 파일 이름
  originalSha: string // 고칠 때 원본 파일의 지문
  healedAt: string
  symptom: string
  cause: string
}

const failuresPath = (repoRoot: string) => join(repoRoot, '.cache', 'heal', 'failures.jsonl')
export const sha = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12)

export function recordFailure(repoRoot: string, f: Omit<HealFailure, 'at' | 'runId' | 'local'> & { runId?: string | null; scriptPath?: string }): void {
  try {
    mkdirSync(join(repoRoot, '.cache', 'heal'), { recursive: true })
    const { scriptPath, ...rest } = f
    const line: HealFailure = { at: new Date().toISOString(), runId: f.runId ?? process.env.JOBVAULT_RUN_ID ?? null, local: Boolean(scriptPath?.includes('skills.local')), ...rest, message: rest.message.slice(0, 400) }
    appendFileSync(failuresPath(repoRoot), JSON.stringify(line) + '\n')
  } catch { /* 기록 실패로 본 작업을 멈추지 않는다 */ }
}

export function readFailures(repoRoot: string, opts: { runId?: string | null; sinceDays?: number } = {}): HealFailure[] {
  const p = failuresPath(repoRoot)
  if (!existsSync(p)) return []
  const since = Date.now() - (opts.sinceDays ?? 14) * 86_400_000
  return readFileSync(p, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as HealFailure] } catch { return [] } })
    .filter((f) => (opts.runId ? f.runId === opts.runId : Date.parse(f.at) >= since))
}

// 스킬별, 파일별로 묶는다. 고친 뒤(healedAt 이후)에 난 실패만 「고칠 것」으로 센다
export function healTargets(repoRoot: string, opts: { runId?: string | null } = {}): { skill: string; script: string; count: number; kinds: string[]; sample: HealFailure }[] {
  const groups = new Map<string, HealFailure[]>()
  for (const f of readFailures(repoRoot, opts)) {
    const healed = healRecords(repoRoot, f.skill).find((r) => r.file === f.script)
    if (healed && Date.parse(f.at) < Date.parse(healed.healedAt)) continue
    const k = `${f.skill}/${f.script}`
    groups.set(k, [...(groups.get(k) ?? []), f])
  }
  return [...groups.values()].map((xs) => ({ skill: xs[0]!.skill, script: xs[0]!.script, count: xs.length, kinds: [...new Set(xs.map((x) => x.kind))], sample: xs.at(-1)! }))
}

export function healRecords(repoRoot: string, skill: string): HealRecord[] {
  const p = join(repoRoot, '.agents', 'skills.local', skill, 'heal.json')
  if (!existsSync(p)) return []
  try { return (JSON.parse(readFileSync(p, 'utf8')) as { records?: HealRecord[] }).records ?? [] } catch { return [] }
}

// 고친 판마다: 원본이 그 뒤에 바뀌었는지(원본을 다시 써 볼 때), 고친 판이 원본과 똑같은지(지워도 될 때)
export function overrides(repoRoot: string): { skill: string; file: string; originalChanged: boolean; sameAsOriginal: boolean; record: HealRecord | null }[] {
  const base = join(repoRoot, '.agents', 'skills.local')
  if (!existsSync(base)) return []
  const out: ReturnType<typeof overrides> = []
  for (const skill of readdirSync(base).filter((d) => !d.startsWith('_') && !d.startsWith('.'))) {
    const dir = join(base, skill, 'scripts')
    if (!existsSync(dir)) continue
    const recs = healRecords(repoRoot, skill)
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
      const orig = join(repoRoot, '.agents', 'skills', skill, 'scripts', file)
      const origText = existsSync(orig) ? readFileSync(orig, 'utf8') : ''
      const record = recs.find((r) => r.file === file) ?? null
      out.push({
        skill, file, record,
        originalChanged: Boolean(record && origText && sha(origText) !== record.originalSha),
        sameAsOriginal: origText !== '' && sha(origText) === sha(readFileSync(join(dir, file), 'utf8')),
      })
    }
  }
  return out
}
