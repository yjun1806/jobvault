// 서버를 켠다. ./jobvault(scripts/launch.ts)가 부르고, 직접 실행해도 된다: node src/server/main.ts
import { closeOrphanRuns, stopAllRuns, ensureEgoOnPath } from './runner.ts'
import { startScheduler } from './scheduler.ts'
import { removeLegacyInboxDirs } from '../core/inbox.ts'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serve } from '@hono/node-server'
import { Vault } from './vault.ts'
import { createApp } from './app.ts'
import { dataRoot } from '../core/store.ts'
import { initVault } from '../core/ops.ts'

export const HOST = '127.0.0.1'
export const PORT = Number(process.env.JOBVAULT_PORT ?? 4777)

export function startServer(opts: { root?: string; port?: number; quiet?: boolean; scheduler?: boolean } = {}) {
  const root = opts.root ?? dataRoot()
  initVault(root)
  const vault = new Vault(root)
  ensureEgoOnPath()
  closeOrphanRuns(root)
  removeLegacyInboxDirs(root)
  vault.load()
  vault.startWatching()
  // Ctrl+C 로 끌 때 띄운 에이전트를 멈추고 실행 기록을 「멈춤」으로 닫는다
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => {
      stopAllRuns(root)
      process.exit(0)
    })
  }
  const version = (JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }).version
  const app = createApp(vault, { webDir: join(process.cwd(), 'dist', 'web'), version, repoRoot: process.cwd() })
  const port = opts.port ?? PORT
  if (opts.scheduler !== false) startScheduler(root, process.cwd())
  const server = serve({ fetch: app.fetch, hostname: HOST, port })
  if (!opts.quiet) console.log(`jobvault: http://${HOST}:${port}  (데이터: ${root})`)
  return { server, vault, port }
}

if (import.meta.main) {
  startServer()
}
