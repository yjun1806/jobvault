// 켜기 전 준비: Node 버전, 의존성 설치, 화면 빌드. 실행기와 update가 함께 쓴다
import { spawnSync } from 'node:child_process'
import { existsSync, statSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { say, die } from './say.ts'

export function checkNode(): void {
  const [maj = 0, min = 0] = process.versions.node.split('.').map(Number)
  if (maj < 22 || (maj === 22 && min < 18)) die(`Node.js 22.18 이상이 필요합니다(지금 ${process.versions.node}). https://nodejs.org 에서 새로 깔아 주세요.`)
}

function newest(paths: string[]): number {
  let t = 0
  const visit = (p: string) => {
    if (!existsSync(p)) return
    const st = statSync(p)
    if (st.isDirectory()) for (const n of readdirSync(p)) visit(join(p, n))
    else t = Math.max(t, st.mtimeMs)
  }
  for (const p of paths) visit(p)
  return t
}

export function ensureDeps(root: string): void {
  const marker = join(root, 'node_modules', '.modules.yaml')
  const stale = !existsSync(marker) || statSync(marker).mtimeMs < newest([join(root, 'package.json'), join(root, 'pnpm-lock.yaml')])
  if (!stale) return
  // 화면의 「새 판 받기」는 터미널 없이 돈다. pnpm이 확인을 물으면 멈추므로 묻지 않게 한다
  say('처음이거나 바뀐 것이 있어 필요한 것을 설치합니다…')
  const hasPnpm = spawnSync('pnpm', ['--version'], { stdio: 'ignore' }).status === 0
  const r = hasPnpm
    ? spawnSync('pnpm', ['install', '--frozen-lockfile', '--config.confirmModulesPurge=false'], { stdio: 'inherit', cwd: root })
    : spawnSync('npx', ['--yes', 'pnpm@10', 'install', '--frozen-lockfile', '--config.confirmModulesPurge=false'], { stdio: 'inherit', cwd: root })
  if (r.status !== 0) die('설치에 실패했습니다. 위의 오류를 확인해 주세요.')
}

export function ensureWeb(root: string): void {
  const index = join(root, 'dist', 'web', 'index.html')
  const src = [join(root, 'src', 'web'), join(root, 'vite.config.ts'), join(root, 'src', 'shared')]
  if (existsSync(index) && statSync(index).mtimeMs >= newest(src)) return
  say('화면을 준비합니다…')
  const r = spawnSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'], { stdio: 'inherit', cwd: root })
  if (r.status !== 0) die('화면 빌드에 실패했습니다.')
}

export function prepare(root: string): void {
  checkNode()
  ensureDeps(root)
  ensureWeb(root)
}
