// 서버에 저장하는 요청. 결과는 실시간 알림으로도 돌아오므로 화면은 따로 상태를 고치지 않아도 된다
export class ApiError extends Error {
  readonly issues: { path: string; message: string }[]
  constructor(message: string, issues: { path: string; message: string }[] = []) {
    super(message)
    this.issues = issues
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData
  const res = await fetch(url, {
    method,
    headers: { 'x-jobvault': '1', ...(isForm || body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; issues?: { path: string; message: string }[] }
  if (!res.ok || data.ok === false) throw new ApiError(data.message ?? `저장하지 못했습니다(${res.status})`, data.issues ?? [])
  return data as T
}

export const api = {
  patchJob: (id: string, patch: Record<string, unknown>) => call('PATCH', `/api/jobs/${id}`, patch),
  mergeJobs: (keep: string, absorb: string) => call('POST', `/api/jobs/${keep}/merge`, { absorb }),
  markViewed: (id: string) => call('POST', `/api/jobs/${id}/viewed`),
  dismissDuplicate: (id: string, other: string) => call('POST', `/api/jobs/${id}/dismiss-duplicate`, { other }),
  addApplication: (body: Record<string, unknown>) => call<{ id: string }>('POST', '/api/applications', body),
  patchApplication: (id: string, patch: Record<string, unknown>) => call('PATCH', `/api/applications/${id}`, patch),
  attachResume: (id: string, resumeId: string, submittedAt: string) => call('POST', `/api/applications/${id}/resume`, { resumeId, submittedAt }),
  removeDocument: (id: string, index: number) => call('DELETE', `/api/applications/${id}/documents/${index}`),
  addDocument: (id: string, form: FormData) => call('POST', `/api/applications/${id}/documents`, form),
  putSingle: (name: string, body: Record<string, unknown>) => call('PUT', `/api/singles/${name}`, body),
  addResume: (form: FormData) => call<{ id: string }>('POST', '/api/resumes', form),
  setSource: (skill: string, enabled: boolean) => call('POST', `/api/sources/${skill}`, { enabled }),
  addCareer: (input: string) => call<{ action: 'added' | 'exists'; name: string }>('POST', '/api/watchlist', { input }),
  setCareerEnabled: (name: string, enabled: boolean) => call('PATCH', `/api/watchlist/${encodeURIComponent(name)}`, { enabled }),
  confirmCareer: (name: string) => call('POST', `/api/watchlist/${encodeURIComponent(name)}/confirm`),
  checkCareer: (name: string) => call('POST', `/api/watchlist/${encodeURIComponent(name)}/check`),
  todo: async (task: 'find-jobs' | 'update-jobs', ids?: string[]) => (await fetch(`/api/todo?task=${task}${ids?.length ? `&ids=${ids.join(',')}` : ''}`)).json() as Promise<Todo>,
  markAllViewed: () => call('POST', '/api/jobs/viewed-all'),
  removeWatch: (name: string) => call('DELETE', `/api/watchlist/${encodeURIComponent(name)}`),
  skills: async () => (await fetch('/api/skills')).json() as Promise<SkillInfo[]>,
  browser: async (fresh = false) => (await fetch(`/api/browser${fresh ? '?fresh=1' : ''}`)).json() as Promise<BrowserInfo>,
  agents: async (fresh = false) => (await fetch(`/api/agents${fresh ? '?fresh=1' : ''}`)).json() as Promise<AgentInfo[]>,
  measureCommute: (companyId: string) => call<{ started: boolean }>('POST', `/api/companies/${companyId}/commute`, {}),
  commuteMeasuring: async () => (await fetch('/api/commute/measuring')).json() as Promise<string[]>,
  startRun: (body: { agent: string; task: string; target?: string | null; note?: string | null; ids?: string[]; skipLogin?: string[] }) => call<{ id: string }>('POST', '/api/runs', body),
  stopRun: (id: string) => call('POST', `/api/runs/${id}/stop`),
  runLog: async (id: string) => {
    const res = await fetch(`/api/runs/${encodeURIComponent(id)}/log`)
    return res.ok ? ((await res.json()) as { lines: LogLine[] }).lines : []
  },
  loginCheck: (kind: 'source' | 'company') => call<{ result: { name: string; label: string; status: 'ok' | 'login_required' | 'unknown' }[] }>('POST', '/api/login-check', { kind }),
  loginOpen: (skill: string) => call<{ ok: boolean }>('POST', '/api/login-open', { skill }),
}

export type Todo = {
  task: 'find-jobs' | 'update-jobs'
  queryNeeded: string[]
  manualSources: string[]
  judge: { file: string; skill: string; url: string; title: string }[]
  reread: { id: string; title: string; fields: string[] }[]
  companies: { id: string; name: string; skill: string; reason: string }[]
  companiesLeft: Record<string, number>
  commute: { id: string; name: string }[]
  agentNeeded: boolean
  refresh: { sources: number; jobs: number; left: number } | null
}

export type LogLine = { kind: 'say' | 'tool' | 'error' | 'done'; text: string; detail?: string }

export type BrowserInfo = { installed: boolean; version: string | null; path: string | null }

export type AgentInfo = { id: 'claude-code' | 'codex'; label: string; installed: boolean; version: string | null; auth: 'subscription' | 'free-plan' | 'api-key' | 'logged-out' | 'unknown'; plan: string | null; ready: boolean; note: string }

export type SkillInfo = {
  name: string
  description: string
  kind: 'source' | 'company' | 'helper'
  label: string
  summary: string
  icon: boolean
  site: string | null
  needs: string[]
  loginCheck: string | null
  local: boolean
}

// 오류를 사람이 읽을 한 문장으로
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const first = e.issues[0]
    return first ? `${e.message} (${first.path || '전체'}: ${first.message})` : e.message
  }
  return (e as Error).message
}
