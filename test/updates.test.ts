import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUpdater } from '../src/server/updates.ts'

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } }).trim()

// 원격(bare) 하나와 그것을 받은 사본 하나. 원격에 판 하나를 더 올린다
function setup() {
  const base = mkdtempSync(join(tmpdir(), 'jv-upd-'))
  const origin = join(base, 'origin.git')
  const work = join(base, 'work')
  const local = join(base, 'local')
  git(base, 'init', '-q', '--bare', '-b', 'main', origin)
  git(base, 'clone', '-q', origin, work)
  writeFileSync(join(work, 'package.json'), '{"version":"0.1.0"}')
  git(work, 'add', '.'); git(work, 'commit', '-qm', 'a'); git(work, 'tag', 'v0.1.0'); git(work, 'push', '-q', '--tags', 'origin', 'HEAD:main')
  git(base, 'clone', '-q', origin, local)
  writeFileSync(join(work, 'b.txt'), 'b')
  git(work, 'add', '.'); git(work, 'commit', '-qm', 'b'); git(work, 'tag', 'v0.1.1'); git(work, 'push', '-q', '--tags', 'origin', 'HEAD:main')
  return { local }
}

describe('새 판 확인', () => {
  it('받을 판과 커밋 수를 알려 준다', async () => {
    const { local } = setup()
    const u = createUpdater(local, { launched: true, port: 1, isBusy: () => false })
    const info = await u.check()
    expect(info).toMatchObject({ current: '0.1.0', latest: '0.1.1', behind: 1, canApply: true, blocker: null, error: null })
  })

  it('고친 파일이 있으면 받기를 막는다', async () => {
    const { local } = setup()
    writeFileSync(join(local, 'package.json'), '{"version":"9"}')
    const info = await createUpdater(local, { launched: true, port: 1, isBusy: () => false }).check()
    expect(info.canApply).toBe(false)
    expect(info.blocker).toMatch(/고친 파일/)
  })

  it('jobvault 명령으로 켠 서버가 아니면 화면에서 받지 않는다', async () => {
    const { local } = setup()
    const u = createUpdater(local, { launched: false, port: 1, isBusy: () => false })
    expect((await u.check()).canApply).toBe(false)
    expect(await u.apply()).toMatchObject({ ok: false })
  })

  it('조사가 돌고 있으면 받지 않는다', async () => {
    const { local } = setup()
    expect(await createUpdater(local, { launched: true, port: 1, isBusy: () => true }).apply()).toEqual({ ok: false, reason: '조사가 돌고 있습니다. 끝난 뒤에 받아 주세요' })
  })
})
