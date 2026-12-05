// 출퇴근 재기의 기계 단계. 에이전트 없이 ego lite로 네이버 지도 길찾기를 읽고(.agents/skills/commute/scripts/naver-route.ts),
// 실제 선로와 걷는 길 모양까지 붙여(route-shape.ts) 회사 파일에 쓴다.
//
//   node scripts/commute.ts --run RUN-… [--ids 회사id,회사id] [--detail]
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
import { stepRun, upsertCompany, patchSingle } from '../src/core/ops.ts'
import { computeTodo } from '../src/core/todo.ts'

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
const from = prefs.commute.from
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

say(`회사 ${targets.length}곳의 출퇴근을 잽니다(${from}에서)`)
const measured: { id: string; minutes: number }[] = []
const failed: { id: string; message: string }[] = []
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })
for (const [i, t] of targets.entries()) {
  progress(`${targets.length}곳 중 ${i + 1}번째: ${t.name}`)
  say(`[${i + 1}/${targets.length}] ${t.name}`)
  const r = spawnSync(process.execPath, [script(), '--from', from, '--to', t.address, '--mode', mode, ...(values.detail ? ['--detail'] : [])], { cwd: ROOT, encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 16 * 1024 * 1024 })
  const last = `${r.stdout ?? ''}`.trim().split('\n').filter((l) => l.startsWith('{')).pop() ?? ''
  let res: Record<string, unknown> | null = null
  try { res = JSON.parse(last) as Record<string, unknown> } catch { /* 아래에서 실패로 */ }
  if (!res || res.ok !== true) {
    failed.push({ id: t.id, message: String(res?.message ?? '결과를 읽지 못했습니다').slice(0, 200) })
    continue
  }
  try {
    upsertCompany(root, {
      id: t.id, name: t.name,
      address: { text: t.address, coords: res.toCoords ?? null },
      commute: { minutes: res.minutes, route: res.route, via: 'naver', mode, from, basis: '검색한 시각 출발', measuredAt: today, legs: res.legs ?? [], url: res.url ?? null },
    }, 'system')
    if (!prefs.commute.fromCoords && res.fromCoords) {
      patchSingle(root, 'preferences', { commute: { ...prefs.commute, fromCoords: res.fromCoords } }, 'system')
      prefs.commute.fromCoords = res.fromCoords
    }
    measured.push({ id: t.id, minutes: Number(res.minutes) })
  } catch (e) {
    failed.push({ id: t.id, message: (e as Error).message.slice(0, 200) })
  }
}
const summary = `${measured.length}곳 잼${failed.length ? `, 못 잰 곳 ${failed.length}곳` : ''}`
progress(summary, measured.length === 0 && failed.length > 0 ? 'failed' : 'done')
say(summary)
console.log(JSON.stringify({ ok: true, measured, failed }))
