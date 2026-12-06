import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as ops from '../src/core/ops.ts'
import { Vault } from '../src/server/vault.ts'
import { createApp } from '../src/server/app.ts'
import { uniqueFileName } from '../src/server/api.ts'

function setup() {
  const root = join(mkdtempSync(join(tmpdir(), 'jv-api-')), 'data')
  ops.initVault(root)
  const app = createApp(new Vault(root), { webDir: join(root, 'no-web'), version: 'test', repoRoot: process.cwd() })
  return { root, app }
}

const local = { host: '127.0.0.1:4777' }
const fromScreen = { ...local, 'x-jobvault': '1', 'content-type': 'application/json' }

describe('입구 검사', () => {
  it('몸체 모양이 틀리면 400과 이유를 돌려준다', async () => {
    const { app } = setup()
    const res = await app.request('/api/jobs/J-0001/merge', { method: 'POST', headers: fromScreen, body: JSON.stringify({ absorb: 123 }) })
    expect(res.status).toBe(400)
    const j = (await res.json()) as { ok: boolean; issues: { path: string }[] }
    expect(j.ok).toBe(false)
    expect(j.issues[0]?.path).toBe('absorb')
  })

  it('JSON이 아닌 몸체도 400이다', async () => {
    const { app } = setup()
    const res = await app.request('/api/sources/source-wanted', { method: 'POST', headers: fromScreen, body: '{깨짐' })
    expect(res.status).toBe(400)
  })

  it('모르는 에이전트나 일로 실행을 시작하지 않는다', async () => {
    const { app } = setup()
    const a = await app.request('/api/runs', { method: 'POST', headers: fromScreen, body: JSON.stringify({ agent: 'gpt', task: 'find-jobs' }) })
    expect(a.status).toBe(400)
    const b = await app.request('/api/runs', { method: 'POST', headers: fromScreen, body: JSON.stringify({ agent: 'codex', task: 'rm-rf' }) })
    expect(b.status).toBe(400)
  })

  it('주소의 id 형식이 틀리면 400이다', async () => {
    const { app } = setup()
    const res = await app.request('/api/jobs/../../x/viewed', { method: 'POST', headers: fromScreen })
    expect([400, 404]).toContain(res.status)
    const r2 = await app.request('/api/applications/A-1/resume', { method: 'POST', headers: fromScreen, body: JSON.stringify({ resumeId: 'CV-0001' }) })
    expect(r2.status).toBe(400)
  })
})

describe('PATCH /api/singles/:name', () => {
  it('준 칸만 바꾸고 다른 칸은 지우지 않는다', async () => {
    const { root, app } = setup()
    const put = await app.request('/api/singles/settings', {
      method: 'PUT', headers: fromScreen,
      body: JSON.stringify({ defaultAgent: 'codex', browser: 'ego-lite', mapSite: 'kakao', theme: 'dark', claudeModel: 'opus', notify: true }),
    })
    expect(put.status).toBe(200)
    const res = await app.request('/api/singles/settings', { method: 'PATCH', headers: fromScreen, body: JSON.stringify({ notify: false }) })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const saved = JSON.parse(readFileSync(join(root, 'settings.json'), 'utf8')) as Record<string, unknown>
    expect(saved.notify).toBe(false)
    expect(saved).toMatchObject({ defaultAgent: 'codex', mapSite: 'kakao', theme: 'dark', claudeModel: 'opus' })
  })

  it('모르는 설정 이름은 404다', async () => {
    const { app } = setup()
    const res = await app.request('/api/singles/passwd', { method: 'PATCH', headers: fromScreen, body: '{}' })
    expect(res.status).toBe(404)
  })

  it('규격에 안 맞는 값은 400이고 파일을 바꾸지 않는다', async () => {
    const { root, app } = setup()
    await app.request('/api/singles/settings', {
      method: 'PUT', headers: fromScreen,
      body: JSON.stringify({ defaultAgent: null, browser: 'ego-lite', mapSite: 'naver', theme: 'system' }),
    })
    const before = readFileSync(join(root, 'settings.json'), 'utf8')
    const res = await app.request('/api/singles/settings', { method: 'PATCH', headers: fromScreen, body: JSON.stringify({ theme: 'neon' }) })
    expect(res.status).toBe(400)
    expect(readFileSync(join(root, 'settings.json'), 'utf8')).toBe(before)
  })
})

describe('GET /api/files', () => {
  it('data 폴더 밖이나 폴더 자체를 열지 않는다', async () => {
    const { root, app } = setup()
    mkdirSync(join(root, 'resumes', 'CV-0001'), { recursive: true })
    writeFileSync(join(root, 'resumes', 'CV-0001', 'cv.pdf'), '%PDF')
    const ok = await app.request('/api/files/resumes/CV-0001/cv.pdf', { headers: local })
    expect(ok.status).toBe(200)
    for (const path of [
      '/api/files/resumes/CV-0001/..',
      '/api/files/resumes/CV-0001/%2e%2e',
      '/api/files/resumes/CV-0001/%2e%2e%2f%2e%2e%2fsettings.json',
      '/api/files/resumes/CV-0001/resume.json',
    ]) {
      const res = await app.request(path, { headers: local })
      expect(res.status, path).toBe(404)
    }
    // 주소 앞부분의 %2e%2e 는 라우터가 경로를 풀어 /api/files 밖으로 나가므로 파일 길에 닿지 않는다(화면 없음 503)
    const outside = await app.request('/api/files/%2e%2e/%2e%2e/package.json', { headers: local })
    expect(outside.status).not.toBe(200)
    expect(await outside.text()).not.toContain('"name"')
  })
})

describe('다른 사이트에서 온 요청', () => {
  it('머리글 없는 쓰기 요청은 403이다', async () => {
    const { app } = setup()
    const res = await app.request('/api/jobs/viewed-all', { method: 'POST', headers: local })
    expect(res.status).toBe(403)
  })

  it('프로세스를 띄우거나 data 전체를 읽는 GET도 머리글이 있어야 한다', async () => {
    const { app } = setup()
    for (const path of ['/api/agents?fresh=1', '/api/browser?fresh=1', '/api/todo?task=find-jobs', '/api/heal/overrides']) {
      const res = await app.request(path, { headers: local })
      expect(res.status, path).toBe(403)
    }
  })

  it('localhost가 아닌 주소로 온 요청은 403이다', async () => {
    const { app } = setup()
    const res = await app.request('/api/state', { headers: { host: 'evil.example:4777' } })
    expect(res.status).toBe(403)
  })
})

describe('uniqueFileName', () => {
  it('같은 이름이 있으면 -2, -3을 붙이고 덮어쓰지 않는다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jv-upload-'))
    expect(uniqueFileName(dir, '포트폴리오.pdf')).toBe('포트폴리오.pdf')
    writeFileSync(join(dir, '포트폴리오.pdf'), 'a')
    expect(uniqueFileName(dir, '포트폴리오.pdf')).toBe('포트폴리오-2.pdf')
    writeFileSync(join(dir, '포트폴리오-2.pdf'), 'b')
    expect(uniqueFileName(dir, '포트폴리오.pdf')).toBe('포트폴리오-3.pdf')
  })

  it('경로와 위험한 이름을 걷어 낸다', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jv-upload-'))
    expect(uniqueFileName(dir, '../../etc/passwd')).toBe('passwd')
    expect(uniqueFileName(dir, '..')).toBe('file')
    expect(uniqueFileName(dir, 'resume.json')).toBe('file')
  })
})
