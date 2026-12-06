// 오토힐링(auto-heal 스킬)의 도구. 원본(.agents/skills/)은 건드리지 않고, 고친 판을 .agents/skills.local/ 에 둔다.
//
//   node scripts/heal.ts status [--run RUN-…]       고칠 것(최근 실패를 스킬, 파일별로)과 고친 판 상태
//   node scripts/heal.ts start <스킬>                원본 scripts/ 폴더를 고친 판 자리에 복사한다(이미 있으면 그대로)
//   node scripts/heal.ts done <스킬> --file <파일> --symptom "…" --cause "…"
//                                                    고친 것을 기록하고 원본과의 차이를 heal.patch 로 남긴다
//   node scripts/heal.ts retire <스킬>               고친 판을 걷는다(원본이 고쳐졌을 때). _retired/ 로 옮겨 두며 지우지 않는다
//
// 결과는 표준 출력 한 줄 JSON
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { healTargets, healRecords, overrides, sha, type HealRecord } from '../src/core/heal.ts'

const ROOT = process.cwd()
const [cmd, skill] = process.argv.slice(2)
const { values } = parseArgs({ args: process.argv.slice(skill && !skill.startsWith('--') ? 4 : 3), options: { run: { type: 'string' }, file: { type: 'string' }, symptom: { type: 'string' }, cause: { type: 'string' } } })
const out = (o: unknown) => { console.log(JSON.stringify(o)); process.exit(0) }
const fail = (message: string) => { console.log(JSON.stringify({ ok: false, message })); process.exit(1) }
const orig = (s: string) => join(ROOT, '.agents', 'skills', s)
const local = (s: string) => join(ROOT, '.agents', 'skills.local', s)
const valid = (s: string | undefined): s is string => Boolean(s && /^[a-z0-9][a-z0-9-]*$/.test(s))

if (cmd === 'status') {
  out({ ok: true, targets: healTargets(ROOT, { runId: values.run ?? null }), overrides: overrides(ROOT) })
}

if (cmd === 'start') {
  if (!valid(skill) || !existsSync(join(orig(skill), 'scripts'))) fail(`scripts/ 가 있는 스킬이 아닙니다: ${skill}`)
  const dest = join(local(skill!), 'scripts')
  // 폴더째 복사한다. 스크립트끼리 ./lib.ts 처럼 서로 불러 쓰기 때문이다. 이미 고친 판이 있으면 덮지 않는다
  if (!existsSync(dest)) {
    mkdirSync(local(skill!), { recursive: true })
    cpSync(join(orig(skill!), 'scripts'), dest, { recursive: true })
  }
  out({ ok: true, dir: `.agents/skills.local/${skill}/scripts`, copied: true })
}

if (cmd === 'done') {
  if (!valid(skill) || !values.file || !values.symptom || !values.cause) fail('heal.ts done <스킬> --file <파일> --symptom "…" --cause "…"')
  const o = join(orig(skill!), 'scripts', values.file!)
  const l = join(local(skill!), 'scripts', values.file!)
  if (!existsSync(o) || !existsSync(l)) fail(`원본이나 고친 판에 ${values.file}가 없습니다`)
  const record: HealRecord = { file: values.file!, originalSha: sha(readFileSync(o, 'utf8')), healedAt: new Date().toISOString(), symptom: values.symptom!, cause: values.cause! }
  const records = [...healRecords(ROOT, skill!).filter((r) => r.file !== values.file), record]
  writeFileSync(join(local(skill!), 'heal.json'), JSON.stringify({ records }, null, 2) + '\n')
  // 원본에 기여할 때 쓸 차이. 원본 저장소에서 git apply 로 그대로 쓸 수 있게 경로를 원본 기준으로 맞춘다
  const rel = `.agents/skills/${skill}/scripts/${values.file}`
  const relLocal = `.agents/skills.local/${skill}/scripts/${values.file}`
  const d = spawnSync('git', ['diff', '--no-index', '--', rel, relLocal], { cwd: ROOT, encoding: 'utf8' })
  const patch = (d.stdout ?? '').split(relLocal).join(rel)
  const patchPath = join(local(skill!), `${values.file!.replace(/\.ts$/, '')}.patch`)
  writeFileSync(patchPath, patch)
  out({ ok: true, record, patch: patchPath.slice(ROOT.length + 1) })
}

if (cmd === 'retire') {
  if (!valid(skill) || !existsSync(local(skill!))) fail(`고친 판이 없습니다: ${skill}`)
  const dest = join(ROOT, '.agents', 'skills.local', '_retired', `${skill}-${new Date().toISOString().slice(0, 10)}`)
  mkdirSync(join(ROOT, '.agents', 'skills.local', '_retired'), { recursive: true })
  renameSync(local(skill!), dest)
  out({ ok: true, movedTo: dest.slice(ROOT.length + 1) })
}

fail('node scripts/heal.ts status|start|done|retire')
