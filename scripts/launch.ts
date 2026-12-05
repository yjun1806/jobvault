// ./jobvault 가 부르는 실행기. 필요한 준비를 알아서 하고 화면을 연다.
//   ./jobvault            내 데이터(data/)로 연다
//   ./jobvault --demo     가상 데이터(examples/data의 사본)로 연다
//   ./jobvault --no-open  브라우저를 열지 않는다
import { spawnSync, spawn } from 'node:child_process'
import { existsSync, statSync, readdirSync, cpSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseArgs } from 'node:util'

const ROOT = process.cwd()
const { values } = parseArgs({ options: { demo: { type: 'boolean' }, 'no-open': { type: 'boolean' }, port: { type: 'string' } } })

function say(msg: string) {
  console.log(`jobvault  ${msg}`)
}

function die(msg: string): never {
  console.error(`jobvault  ${msg}`)
  process.exit(1)
}

// 1. Node 버전
const [maj = 0, min = 0] = process.versions.node.split('.').map(Number)
if (maj < 22 || (maj === 22 && min < 18)) die(`Node.js 22.18 이상이 필요합니다(지금 ${process.versions.node}). https://nodejs.org 에서 새로 깔아 주세요.`)

// 2. 의존성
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

const marker = join(ROOT, 'node_modules', '.modules.yaml')
const needInstall = !existsSync(marker) || statSync(marker).mtimeMs < newest([join(ROOT, 'package.json'), join(ROOT, 'pnpm-lock.yaml')])
if (needInstall) {
  say('처음이거나 바뀐 것이 있어 필요한 것을 설치합니다…')
  const hasPnpm = spawnSync('pnpm', ['--version'], { stdio: 'ignore' }).status === 0
  const r = hasPnpm
    ? spawnSync('pnpm', ['install', '--frozen-lockfile'], { stdio: 'inherit' })
    : spawnSync('npx', ['--yes', 'pnpm@10', 'install', '--frozen-lockfile'], { stdio: 'inherit' })
  if (r.status !== 0) die('설치에 실패했습니다. 위의 오류를 확인해 주세요.')
}

// 3. 화면 빌드(화면 코드가 바뀌었으면 다시)
const webIndex = join(ROOT, 'dist', 'web', 'index.html')
const webSrc = [join(ROOT, 'src', 'web'), join(ROOT, 'vite.config.ts'), join(ROOT, 'src', 'shared')]
if (!existsSync(webIndex) || statSync(webIndex).mtimeMs < newest(webSrc)) {
  say('화면을 준비합니다…')
  const r = spawnSync(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'warn'], { stdio: 'inherit' })
  if (r.status !== 0) die('화면 빌드에 실패했습니다.')
}

// 4. 데이터 폴더
if (values.demo) {
  const dir = join(mkdtempSync(join(tmpdir(), 'jobvault-demo-')), 'data')
  cpSync(join(ROOT, 'examples', 'data'), dir, { recursive: true })
  process.env.JOBVAULT_DATA = dir
  say(`가상 데이터로 엽니다. 바꾼 내용은 ${dir} 에만 남습니다.`)
}

// 5. 이미 켜져 있으면 창만 연다
const port = Number(values.port ?? process.env.JOBVAULT_PORT ?? 4777)
const url = `http://127.0.0.1:${port}`

async function running(): Promise<'jobvault' | 'other' | 'none'> {
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(800) })
    const body = (await res.json()) as { app?: string; root?: string }
    if (body.app !== 'jobvault') return 'other'
    // 다른 데이터 폴더로 켜진 것이면(예: --demo) 겹치지 않게 새로 켠다
    const wanted = process.env.JOBVAULT_DATA ?? join(ROOT, 'data')
    return body.root === wanted ? 'jobvault' : 'other'
  } catch {
    return 'none'
  }
}

function openBrowser(target: string) {
  if (values['no-open']) return
  const cmd = process.platform === 'darwin' ? ['open', [target]] as const
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', target]] as const
      : ['xdg-open', [target]] as const
  spawn(cmd[0], [...cmd[1]], { stdio: 'ignore', detached: true }).unref()
}

const state = await running()
if (state === 'jobvault') {
  say(`이미 켜져 있습니다: ${url}`)
  const health = (await (await fetch(`${url}/api/health`)).json()) as { clients?: number }
  if ((health.clients ?? 0) > 0) say('열려 있는 창이 있어서 새 창은 열지 않습니다.')
  else openBrowser(url)
  process.exit(0)
}
if (state === 'other') die(`${port}번 포트를 다른 프로그램이 쓰고 있습니다. ./jobvault --port 4787 처럼 다른 번호로 열어 주세요.`)

process.env.JOBVAULT_PORT = String(port)
const { startServer } = await import('../src/server/main.ts')
const { connectedClients } = await import('../src/server/app.ts')
startServer({ port, quiet: true })
say(`열었습니다: ${url}`)
say('끄려면 이 창에서 Ctrl+C 를 누르세요.')
// 전에 열어 둔 창이 있으면 몇 초 안에 다시 붙어서 스스로 새로고침한다. 붙는 창이 없을 때만 새 창을 연다
if (!values['no-open']) {
  const until = Date.now() + 4000
  while (connectedClients() === 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 200))
  if (connectedClients() > 0) say('열려 있던 창을 새로고침했습니다.')
  else openBrowser(url)
}
