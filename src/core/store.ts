// data/ 폴더 읽기와 쓰기. 쓰기는 임시 파일에 쓴 뒤 이름을 바꿔, 끊겨도 반쯤 쓴 파일이 남지 않게 한다.
// 서버와 jv가 동시에 쓰지 않도록 data/.lock 디렉터리를 잠금으로 쓴다.
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { randomBytes } from 'node:crypto'

export function dataRoot(): string {
  const fromEnv = process.env.JOBVAULT_DATA
  return resolve(fromEnv && fromEnv.length > 0 ? fromEnv : join(process.cwd(), 'data'))
}

export function abs(root: string, rel: string): string {
  const p = resolve(root, rel)
  if (p !== root && !p.startsWith(root + sep)) throw new Error(`data 폴더 밖의 경로입니다: ${rel}`)
  return p
}

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'))
}

// 2칸 들여쓰기, 끝 줄바꿈. 사람이 읽고 git diff를 봐도 편한 모양으로 통일한다
export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n'
}

export function writeJsonAtomic(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(tmp, formatJson(value))
  renameSync(tmp, path)
}

const LOCK_STALE_MS = 30_000

export function withLock<T>(root: string, fn: () => T): T {
  const lock = join(root, '.lock')
  mkdirSync(root, { recursive: true })
  const deadline = Date.now() + 10_000
  for (;;) {
    try {
      mkdirSync(lock)
      break
    } catch {
      // 오래된 잠금(프로세스가 죽어 남은 것)은 치운다
      try {
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) rmSync(lock, { recursive: true, force: true })
      } catch { /* 이미 풀렸다 */ }
      if (Date.now() > deadline) throw new Error('data 폴더 잠금을 10초 안에 얻지 못했습니다. 다른 쓰기가 끝나면 다시 해 주세요.')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
    }
  }
  try {
    return fn()
  } finally {
    rmSync(lock, { recursive: true, force: true })
  }
}

// data/ 안의 모든 파일(상대 경로). 숨김 폴더 .history, .lock은 빼지 않는다: 검사가 판단한다
export function walk(root: string): string[] {
  if (!existsSync(root)) return []
  const out: string[] = []
  const visit = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      const st = statSync(p)
      if (st.isDirectory()) {
        if (relative(root, p) === '.lock' || relative(root, p) === '.history') {
          out.push(relative(root, p).split(sep).join('/') + '/')
          continue
        }
        visit(p)
      } else {
        out.push(relative(root, p).split(sep).join('/'))
      }
    }
  }
  visit(root)
  return out.sort()
}

export function nowIso(): string {
  // 내 컴퓨터 시간대의 오프셋을 붙인 ISO 시각
  const d = new Date()
  const off = -d.getTimezoneOffset()
  const sign = off >= 0 ? '+' : '-'
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0')
  const local = new Date(d.getTime() + off * 60_000).toISOString().slice(0, 19)
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`
}

export function today(): string {
  return nowIso().slice(0, 10)
}
