// 새 판 확인과 받기. 확인은 서버가 켜져 있는 동안 하루에 한 번(켜고 1분 뒤 첫 확인).
// 받기는 jobvault update 를 따로 띄워서 한다. 그 프로세스가 이 서버를 끄고, 새 판을 받아 준비한 뒤 다시 켠다
import { execFile, spawn } from 'node:child_process'
import { mkdirSync, openSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { readVersion } from './version.ts'

const run = promisify(execFile)
const DAY_MS = 24 * 60 * 60 * 1000

export type UpdateInfo = {
  current: string
  latest: string | null // 원격 main의 판. 아직 확인 전이거나 확인에 실패하면 null
  behind: number // 받을 커밋 수
  checkedAt: string | null
  canApply: boolean // 화면 버튼으로 받을 수 있나(jobvault 명령으로 켠 서버만)
  blocker: string | null // 받을 수 없는 까닭
  error: string | null
}

async function git(repoRoot: string, args: string[], timeout = 30_000): Promise<string> {
  const { stdout } = await run('git', args, { cwd: repoRoot, timeout, encoding: 'utf8' })
  return stdout.trim()
}

// 받기를 막는 것: 이 폴더에서 고친 파일, 이어 붙일 수 없는 기록
export async function updateBlocker(repoRoot: string): Promise<string | null> {
  const dirty = await git(repoRoot, ['status', '--porcelain', '--untracked-files=no'])
  if (dirty) return '이 폴더에서 고친 파일이 있어서 받을 수 없습니다. 터미널에서 git status 로 확인해 주세요'
  try {
    await git(repoRoot, ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'])
  } catch {
    return '이 폴더의 기록이 새 판과 이어지지 않습니다. 터미널에서 jobvault update 를 실행해 주세요'
  }
  return null
}

export function createUpdater(repoRoot: string, opts: { launched: boolean; port: number; isBusy: () => boolean }) {
  let info: UpdateInfo = { current: readVersion(repoRoot), latest: null, behind: 0, checkedAt: null, canApply: false, blocker: null, error: null }
  let applying = false

  async function check(): Promise<UpdateInfo> {
    const current = readVersion(repoRoot)
    try {
      await git(repoRoot, ['fetch', '--quiet', '--tags', 'origin', 'main'])
      const behind = Number(await git(repoRoot, ['rev-list', '--count', 'HEAD..origin/main']))
      const tag = await git(repoRoot, ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*', 'origin/main']).catch(() => '')
      const blocker = behind > 0 ? await updateBlocker(repoRoot) : null
      info = { current, latest: tag ? tag.replace(/^v/, '') : current, behind, checkedAt: new Date().toISOString(), canApply: opts.launched && !blocker, blocker: opts.launched ? blocker : '터미널에서 jobvault update 로 받아 주세요', error: null }
    } catch (e) {
      info = { ...info, current, checkedAt: new Date().toISOString(), error: '새 판을 확인하지 못했습니다(인터넷 연결이나 git 설정을 확인해 주세요)' }
      void e
    }
    return info
  }

  function start() {
    setTimeout(() => void check(), 60_000).unref()
    setInterval(() => void check(), DAY_MS).unref()
  }

  // 따로 띄운 jobvault update 가 이 서버를 끄고 새 판으로 다시 켠다. 화면은 다시 붙으면서 새로고침한다
  async function apply(): Promise<{ ok: true } | { ok: false; reason: string }> {
    if (applying) return { ok: true }
    if (!opts.launched) return { ok: false, reason: '터미널에서 jobvault update 로 받아 주세요' }
    if (opts.isBusy()) return { ok: false, reason: '조사가 돌고 있습니다. 끝난 뒤에 받아 주세요' }
    const fresh = await check()
    if (fresh.error) return { ok: false, reason: fresh.error }
    if (fresh.behind === 0) return { ok: false, reason: '이미 최신입니다' }
    if (fresh.blocker) return { ok: false, reason: fresh.blocker }
    applying = true
    mkdirSync(join(repoRoot, '.cache'), { recursive: true })
    const log = openSync(join(repoRoot, '.cache', 'update.log'), 'a')
    spawn(process.execPath, [join(repoRoot, 'scripts', 'launch.ts'), 'update', '--port', String(opts.port)], { cwd: repoRoot, detached: true, stdio: ['ignore', log, log], env: process.env }).unref()
    return { ok: true }
  }

  return { info: () => info, check, start, apply }
}
