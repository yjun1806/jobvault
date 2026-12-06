// 화면에서 고친 것을 저장하는 길. 모두 core/ops 를 거쳐 규격 검사 뒤에 쓴다. 누가 바꿨는지는 user.
import { existsSync, readFileSync } from 'node:fs'
import { extname } from 'node:path'
import type { Hono, Context } from 'hono'
import * as ops from '../core/ops.ts'
import { abs, today } from '../core/store.ts'
import { listSkills } from '../core/skills.ts'
import { readRunLog } from './runlog.ts'
import { parseCareerInput, checkCareerSite } from './careers.ts'
import { computeTodo } from '../core/todo.ts'
import { siteIcon } from './icons.ts'
import { measureCommuteDetail, measuringCompanies } from './commute.ts'
import { startResearch, detectBrowser, detectAgents, startAgentRun, stopRun, RunError, enabledSkills, checkLogin, openLoginPage, type AgentId, type Task } from './runner.ts'

const BY = 'user'

function watchEntries(root: string): { name: string; careersUrl: string | null }[] {
  const p = abs(root, 'watchlist.json')
  if (!existsSync(p)) return []
  try { return (JSON.parse(readFileSync(p, 'utf8')) as { companies?: { name: string; careersUrl: string | null }[] }).companies ?? [] } catch { return [] }
}

async function json(c: Context): Promise<Record<string, unknown>> {
  try {
    return (await c.req.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

async function fileFrom(c: Context): Promise<{ fields: Record<string, string>; file: { name: string; bytes: Uint8Array } | null }> {
  const form = await c.req.parseBody()
  const fields: Record<string, string> = {}
  let file: { name: string; bytes: Uint8Array } | null = null
  for (const [k, v] of Object.entries(form)) {
    if (typeof v === 'string') fields[k] = v
    else if (v instanceof File && v.size > 0) file = { name: v.name, bytes: new Uint8Array(await v.arrayBuffer()) }
  }
  return { fields, file }
}

const MIME: Record<string, string> = { '.pdf': 'application/pdf', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }

export function mountWriteApi(app: Hono, root: string, repoRoot: string) {
  // 규격 오류는 400과 이유, 그 밖은 500
  app.onError((err, c) => {
    if (err instanceof ops.ValidationError) return c.json({ ok: false, message: err.message, issues: err.issues }, 400)
    return c.json({ ok: false, message: err.message }, 500)
  })

  app.patch('/api/jobs/:id', async (c) => {
    ops.setJob(root, c.req.param('id'), await json(c), BY)
    return c.json({ ok: true })
  })
  app.post('/api/jobs/viewed-all', (c) => c.json({ ok: true, count: ops.markAllViewed(root, BY) }))
  app.post('/api/jobs/:id/viewed', (c) => {
    ops.markViewed(root, c.req.param('id'), BY)
    return c.json({ ok: true })
  })
  app.post('/api/jobs/:id/merge', async (c) => {
    const { absorb } = await json(c)
    ops.mergeJobs(root, c.req.param('id'), String(absorb), BY)
    return c.json({ ok: true })
  })
  app.post('/api/jobs/:id/dismiss-duplicate', async (c) => {
    const { other } = await json(c)
    ops.dismissDuplicate(root, c.req.param('id'), String(other), BY)
    return c.json({ ok: true })
  })

  app.post('/api/applications', async (c) => c.json({ ok: true, ...ops.addApplication(root, await json(c), BY) }))
  app.patch('/api/applications/:id', async (c) => {
    ops.setApplication(root, c.req.param('id'), await json(c), BY)
    return c.json({ ok: true })
  })
  app.post('/api/applications/:id/resume', async (c) => {
    const { resumeId, submittedAt } = await json(c)
    ops.attachResume(root, c.req.param('id'), String(resumeId), typeof submittedAt === 'string' ? submittedAt : today(), BY)
    return c.json({ ok: true })
  })
  app.delete('/api/applications/:id/documents/:index', (c) => {
    ops.removeAppDocument(root, c.req.param('id'), Number(c.req.param('index')), BY)
    return c.json({ ok: true })
  })
  app.post('/api/applications/:id/documents', async (c) => {
    const { fields, file } = await fileFrom(c)
    const kind = (['portfolio', 'cover-letter', 'answer', 'other', 'resume'] as const).find((k) => k === fields.kind) ?? 'other'
    ops.addAppDocument(root, c.req.param('id'), { kind, label: fields.label || file?.name || '서류', submittedAt: fields.submittedAt || today() }, file, BY)
    return c.json({ ok: true })
  })

  app.put('/api/singles/:name', async (c) => {
    const name = c.req.param('name') as ops.SingleName
    if (!ops.singleNames.includes(name)) return c.json({ ok: false, message: '모르는 설정입니다' }, 404)
    ops.setSingle(root, name, await json(c), BY)
    return c.json({ ok: true })
  })

  app.post('/api/resumes', async (c) => {
    const { fields, file } = await fileFrom(c)
    const r = ops.addResume(root, { label: fields.label || file?.name || '이력서', date: fields.date || today(), isSource: fields.isSource === 'true', note: fields.note ?? '' }, file, BY)
    return c.json({ ok: true, ...r })
  })

  app.post('/api/sources/:skill', async (c) => {
    const { enabled } = await json(c)
    ops.setSourceEnabled(root, c.req.param('skill'), Boolean(enabled), BY)
    return c.json({ ok: true })
  })

  // 회사 채용 사이트: 입력 하나(회사 이름 또는 채용 페이지 주소). 주소면 바로 열린 공고 수를 확인한다
  app.post('/api/watchlist', async (c) => {
    const { input } = await json(c)
    const text = String(input ?? '').trim()
    if (!text) return c.json({ ok: false, message: '회사 이름이나 채용 페이지 주소를 적어 주세요' }, 400)
    let entry
    try { entry = parseCareerInput(root, text) } catch { return c.json({ ok: false, message: '주소를 읽지 못했습니다' }, 400) }
    const r = ops.addWatch(root, entry, BY)
    if (r.action === 'added' && entry.careersUrl) checkCareerSite(root, repoRoot, entry.name, entry.careersUrl)
    return c.json({ ok: true, ...r, name: entry.name })
  })
  app.patch('/api/watchlist/:name', async (c) => {
    const { enabled } = await json(c)
    ops.updateWatch(root, c.req.param('name'), { enabled: Boolean(enabled) }, BY)
    return c.json({ ok: true })
  })
  // 에이전트가 찾은 주소를 쓰기로 한다
  app.post('/api/watchlist/:name/confirm', (c) => {
    const name = c.req.param('name')
    ops.updateWatch(root, name, { confirmSuggested: true }, BY)
    const w = watchEntries(root).find((x) => x.name === name)
    if (w?.careersUrl) checkCareerSite(root, repoRoot, name, w.careersUrl)
    return c.json({ ok: true })
  })
  app.post('/api/watchlist/:name/check', (c) => {
    const name = c.req.param('name')
    const w = watchEntries(root).find((x) => x.name === name)
    if (!w?.careersUrl) return c.json({ ok: false, message: '채용 페이지 주소가 없습니다' }, 400)
    checkCareerSite(root, repoRoot, name, w.careersUrl)
    return c.json({ ok: true })
  })
  app.delete('/api/watchlist/:name', (c) => {
    ops.removeWatch(root, c.req.param('name'), BY)
    return c.json({ ok: true })
  })

  // 출퇴근 경로 그리기(실제 선로와 걷는 길). 시간만 잰 회사에 사용자가 누를 때만
  app.post('/api/companies/:id/commute', (c) => {
    const id = c.req.param('id')
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !existsSync(abs(root, `companies/${id}.json`))) return c.json({ ok: false, message: '회사를 찾지 못했습니다' }, 404)
    return c.json({ ok: true, ...measureCommuteDetail(root, repoRoot, id) })
  })
  app.get('/api/commute/measuring', (c) => c.json(measuringCompanies()))

  app.get('/api/skills', (c) => c.json(listSkills(repoRoot).map(({ dir: _d, ...rest }) => rest)))

  // 조사 사이트 아이콘(처음 한 번 사이트에서 받아 .cache/icons 에 둔다)
  app.get('/api/skills/:name/icon', async (c) => {
    const skill = listSkills(repoRoot).find((x) => x.name === c.req.param('name'))
    if (!skill?.icon || !skill.site) return c.body(null, 404)
    const got = await siteIcon(repoRoot, skill.name, skill.site)
    if (!got) return c.body(null, 404)
    return c.body(new Uint8Array(got.body), 200, { 'content-type': got.type, 'cache-control': 'max-age=86400', 'x-content-type-options': 'nosniff' })
  })

  // 내 이력서와 낸 서류 파일 열기(읽기 전용, data 폴더 안만)
  app.get('/api/files/*', (c) => {
    const rel = decodeURIComponent(c.req.path.replace(/^\/api\/files\//, ''))
    if (!/^(resumes\/CV-\d{4,}|applications\/A-\d{4,})\/[^/]+$/.test(rel) || rel.endsWith('.json')) return c.text('열 수 없는 파일입니다', 404)
    const p = abs(root, rel)
    if (!existsSync(p)) return c.text('파일이 없습니다', 404)
    return c.body(readFileSync(p), 200, { 'Content-Type': MIME[extname(p).toLowerCase()] ?? 'application/octet-stream' })
  })
}

// ---------------------------------------------------------------- 에이전트 실행

export function mountRunApi(app: Hono, root: string, repoRoot: string) {
  app.get('/api/agents', (c) => c.json(detectAgents(c.req.query('fresh') === '1')))
  // 조사 미리 보기: 기계 단계와 에이전트가 할 일의 양
  app.get('/api/todo', (c) => {
    const task = c.req.query('task') === 'update-jobs' ? 'update-jobs' : 'find-jobs'
    const ids = (c.req.query('ids') ?? '').split(',').filter(Boolean)
    return c.json(computeTodo(root, repoRoot, task, { ids: ids.length ? ids : null }))
  })
  app.get('/api/browser', (c) => c.json(detectBrowser(c.req.query('fresh') === '1')))

  // 실행 기록을 사람이 읽을 줄로(화면이 진행 중에 몇 초마다 다시 읽는다)
  app.get('/api/runs/:id/log', (c) => {
    const lines = readRunLog(root, c.req.param('id'))
    return lines ? c.json({ lines }) : c.json({ error: '실행 기록이 없습니다' }, 404)
  })

  // 로그인이 필요한 켜진 스킬의 로그인 상태를 확인한다
  app.post('/api/login-check', async (c) => {
    const { kind } = await json(c)
    const list = enabledSkills(root, repoRoot, kind === 'source' ? 'source' : 'company').filter((s) => s.needs.includes('login'))
    const result = list.map((s) => {
      const status = checkLogin(s)
      ops.setLoginStatus(root, s.name, status, 'system')
      return { name: s.name, label: s.label, status }
    })
    return c.json({ ok: true, result })
  })

  app.post('/api/login-open', async (c) => {
    const { skill } = await json(c)
    const s = listSkills(repoRoot).find((x) => x.name === skill)
    if (!s) return c.json({ ok: false, message: '모르는 스킬입니다' }, 404)
    return c.json({ ok: openLoginPage(s) })
  })

  app.post('/api/runs', async (c) => {
    const body = await json(c)
    try {
      if (body.task === 'find-jobs' || body.task === 'update-jobs') {
        const r = startResearch({
          root, repoRoot,
          agent: body.agent as AgentId,
          task: body.task,
          ids: Array.isArray(body.ids) ? body.ids.map(String) : undefined,
          skipLogin: Array.isArray(body.skipLogin) ? body.skipLogin.map(String) : [],
        })
        return c.json({ ok: true, ...r })
      }
      const r = startAgentRun({
        root, repoRoot,
        agent: body.agent as AgentId,
        task: body.task as Task,
        skills: Array.isArray(body.skills) ? body.skills.map(String) : undefined,
        target: typeof body.target === 'string' ? body.target : null,
        note: typeof body.note === 'string' ? body.note.slice(0, 8000) : null,
        skipLogin: Array.isArray(body.skipLogin) ? body.skipLogin.map(String) : [],
      })
      return c.json({ ok: true, ...r })
    } catch (e) {
      if (e instanceof RunError) return c.json({ ok: false, code: e.code, message: e.message }, 409)
      throw e
    }
  })

  app.post('/api/runs/:id/stop', (c) => {
    stopRun(root, c.req.param('id'))
    return c.json({ ok: true })
  })
}
