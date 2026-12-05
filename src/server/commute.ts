// 회사 화면의 「경로 그리기」: 에이전트 없이 scripts/commute.ts --detail 을 그 회사 하나에 돌린다.
// 같은 회사를 겹쳐 돌리지 않는다. 끝나면 회사 파일이 바뀌어 화면이 저절로 다시 그린다
import { spawn } from 'node:child_process'
import { join } from 'node:path'

const running = new Map<string, number>() // 회사 id → 시작 시각

export function measuringCompanies(): string[] {
  return [...running.keys()]
}

export function measureCommuteDetail(root: string, repoRoot: string, companyId: string): { started: boolean } {
  if (running.has(companyId)) return { started: false }
  running.set(companyId, Date.now())
  const child = spawn(process.execPath, [join(repoRoot, 'scripts', 'commute.ts'), '--ids', companyId, '--detail'], {
    cwd: repoRoot,
    env: { ...process.env, JOBVAULT_DATA: root },
    stdio: 'ignore',
  })
  const timer = setTimeout(() => child.kill('SIGTERM'), 10 * 60_000)
  const done = () => { clearTimeout(timer); running.delete(companyId) }
  child.on('close', done)
  child.on('error', done)
  return { started: true }
}
