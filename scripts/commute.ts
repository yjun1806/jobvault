// 출퇴근 재기의 기계 단계. 에이전트 없이 ego lite로 네이버 지도 길찾기를 읽고(.agents/skills/commute/scripts/naver-route.ts),
// 실제 선로와 걷는 길 모양까지 붙여(route-shape.ts) 회사 파일에 쓴다.
//
//   node scripts/commute.ts --run RUN-… [--ids 회사id,회사id] [--detail]
//   세 곳씩 함께 잰다. 잰 시간이 찾는 조건의 한도를 넘으면 그 회사 공고의 적합도에 출퇴근 감점을 한 번 넣는다
//
// 기본은 시간만 빠르게 잰다(공고 업데이트). --detail 은 실제 선로와 걷는 길까지 그린다(회사 화면의 「경로 그리기」 버튼)
//
// 대상(--ids 가 없을 때): 공고 업데이트의 할 일 목록(jv todo update-jobs)의 commute. 주소는 있는데 시간이 없거나 출발지가 바뀐 회사
// 결과(표준 출력 한 줄 JSON): {"ok":true,"measured":[{"id":"…","minutes":52}],"failed":[{"id":"…","message":"…"}]}
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { dataRoot, abs } from '../src/core/store.ts'
import { stepRun, upsertCompany, patchSingle, loadJobs, setJob } from '../src/core/ops.ts'
import { computeTodo } from '../src/core/todo.ts'
import { recordFailure } from '../src/core/heal.ts'

const ROOT = process.cwd()
const { values } = parseArgs({ options: { run: { type: 'string' }, ids: { type: 'string' }, reshape: { type: 'boolean' }, detail: { type: 'boolean' } } })
const root = dataRoot()
const runId = values.run ?? null
const say = (line: string) => process.stderr.write(`commute  ${line}\n`)
const progress = (note: string, status = 'running') => {
  if (!runId) return
  try { stepRun(root, runId, { phase: 'commute', skill: 'commute', status, note }, 'system') } catch { /* 실행 기록이 없어도 잰다 */ }
}

const prefsPath = abs(root, 'profile/preferences.json')
const prefs = existsSync(prefsPath) ? (JSON.parse(readFileSync(prefsPath, 'utf8')) as { commute?: { from: string; fromCoords: unknown; mode: 'transit' | 'car' } }) : null
if (!prefs?.commute?.from) {
  console.log(JSON.stringify({ ok: true, measured: [], failed: [], message: '찾는 조건에 출발지가 없습니다' }))
  process.exit(0)
}
const pc = prefs.commute
const from = pc.from
const mode = prefs.commute.mode ?? 'transit'

// --reshape: 길찾기는 다시 하지 않고, 저장된 구간으로 선로와 걷는 길 모양만 다시 그린다(좌표가 빈 역도 다시 찾는다)
if (values.reshape) {
  const { readdirSync } = await import('node:fs')
  const { shapeLegs } = await import('../.agents/skills/commute/scripts/route-shape.ts')
  const fromCoords = (prefs.commute.fromCoords as { lat: number; lng: number } | null) ?? null
  const files = readdirSync(abs(root, 'companies')).filter((f) => f.endsWith('.json'))
  let n = 0
  for (const f of files) {
    const c = JSON.parse(readFileSync(abs(root, `companies/${f}`), 'utf8')) as { id: string; name: string; address: { coords: { lat: number; lng: number } | null }; commute: { legs: Parameters<typeof shapeLegs>[0] } | null }
    if (values.ids && !values.ids.split(',').includes(c.id)) continue
    if (!c.commute?.legs.length) continue
    say(`${c.name} 모양 다시 그리기`)
    const legs = await shapeLegs(c.commute.legs, fromCoords, c.address.coords)
    upsertCompany(root, { id: c.id, name: c.name, commute: { ...c.commute, legs } }, 'system')
    n++
  }
  console.log(JSON.stringify({ ok: true, reshaped: n }))
  process.exit(0)
}

const ids = values.ids ? values.ids.split(',').map((x) => x.trim()).filter(Boolean) : null
const targets = ids
  ? ids.map((id) => JSON.parse(readFileSync(abs(root, `companies/${id}.json`), 'utf8')) as { id: string; name: string; address: { text: string | null } })
    .filter((c) => c.address.text).map((c) => ({ id: c.id, name: c.name, address: c.address.text! }))
  : computeTodo(root, ROOT, 'update-jobs').commute

if (targets.length === 0) {
  progress('잴 회사가 없습니다', 'done')
  console.log(JSON.stringify({ ok: true, measured: [], failed: [] }))
  process.exit(0)
}

function script(): string {
  const local = join(ROOT, '.agents', 'skills.local', 'commute', 'scripts', 'naver-route.ts')
  return existsSync(local) ? local : join(ROOT, '.agents', 'skills', 'commute', 'scripts', 'naver-route.ts')
}

say(`회사 ${targets.length}곳의 출퇴근을 잽니다(${from}에서, 세 곳씩 함께)`)
const measured: { id: string; minutes: number }[] = []
const failed: { id: string; message: string }[] = []
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
const { spawn } = await import('node:child_process')
const route = (t: { address: string }) => new Promise<Record<string, unknown> | null>((resolve) => {
  const child = spawn(process.execPath, [script(), '--from', from, '--to', t.address, '--mode', mode, ...(values.detail ? ['--detail'] : [])], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
  let out = ''
  const kill = setTimeout(() => child.kill(), 8 * 60_000)
  child.stdout.on('data', (d: Buffer) => { out += d.toString() })
  child.on('close', () => {
    clearTimeout(kill)
    const last = out.trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? ''
    try { resolve(JSON.parse(last) as Record<string, unknown>) } catch { resolve(null) }
  })
  child.on('error', () => { clearTimeout(kill); resolve(null) })
})
let done = 0
const one = async (t: (typeof targets)[number]) => {
  const res = await route(t)
  done++
  progress(`${targets.length}곳 중 ${done}곳: ${t.name}`)
  say(`[${done}/${targets.length}] ${t.name}${res?.ok === true ? ` ${res.minutes}분` : ' 실패'}`)
  if (!res || res.ok !== true) {
    failed.push({ id: t.id, message: String(res?.message ?? '결과를 읽지 못했습니다').slice(0, 200) })
    return
  }
  try {
    upsertCompany(root, {
      id: t.id, name: t.name,
      address: { text: t.address, coords: res.toCoords ?? null },
      commute: { minutes: res.minutes, route: res.route, via: 'naver', mode, from, basis: '검색한 시각 출발', measuredAt: today, legs: res.legs ?? [], url: res.url ?? null },
    }, 'system')
    if (!pc.fromCoords && res.fromCoords) {
      patchSingle(root, 'preferences', { commute: { ...pc, fromCoords: res.fromCoords } }, 'system')
      pc.fromCoords = res.fromCoords
    }
    measured.push({ id: t.id, minutes: Number(res.minutes) })
    penalize(t.id, Number(res.minutes))
  } catch (e) {
    failed.push({ id: t.id, message: (e as Error).message.slice(0, 200) })
  }
}

// 적합도의 출퇴근 감점(job-fit 스킬의 기준): 한도를 넘으면 10점, 1.5배를 넘으면 25점.
// 적합도를 매길 때 출퇴근을 몰랐던 공고(걸리는 점에 「출퇴근」이 없는 것)에만 한 번 적용한다
function penalize(companyId: string, minutes: number) {
  const max = (pc as { maxMinutes?: number | null }).maxMinutes ?? null
  if (!max || minutes <= max) return
  const cut = minutes > max * 1.5 ? 25 : 10
  for (const j of loadJobs(root)) {
    if (j.companyId !== companyId || !j.fit || j.mergedInto !== null) continue
    if (j.fit.gaps.some((g) => g.includes('출퇴근'))) continue
    setJob(root, j.id, { fit: { ...j.fit, score: Math.max(0, j.fit.score - cut), gaps: [...j.fit.gaps, `출퇴근 ${minutes}분으로 한도 ${max}분을 넘는다`] } }, 'system')
  }
}

// 세 곳씩 함께 잰다. 브라우저 작업 공간이 한꺼번에 열리며 엉키지 않게 시작을 2초씩 벌리고,
// 함께 재다 실패한 곳은 끝에 한 곳씩 한 번 더 잰다
const queue = [...targets]
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async (_, w) => {
  await new Promise((r) => setTimeout(r, w * 2000))
  for (let t = queue.shift(); t; t = queue.shift()) await one(t)
}))
const retry = targets.filter((t) => failed.some((f) => f.id === t.id))
for (const t of retry) {
  failed.splice(failed.findIndex((f) => f.id === t.id), 1)
  done--
  await one(t)
}
if (failed.length >= 2 && failed.length / targets.length >= 0.3) {
  const t = targets.find((x) => x.id === failed[0]!.id)
  recordFailure(ROOT, { skill: 'commute', script: 'naver-route.ts', kind: 'failed', step: 'route', message: `${targets.length}곳 중 ${failed.length}곳 실패: ${failed[0]!.message}`, input: t ? JSON.stringify({ from, to: t.address, mode }) : null, runId, scriptPath: script() })
}
const summary = `${measured.length}곳 잼${failed.length ? `, 못 잰 곳 ${failed.length}곳` : ''}`
progress(summary, measured.length === 0 && failed.length > 0 ? 'failed' : 'done')
say(summary)
console.log(JSON.stringify({ ok: true, measured, failed }))
