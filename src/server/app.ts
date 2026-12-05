// 로컬 서버. 127.0.0.1에만 붙는다.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { serveStatic } from '@hono/node-server/serve-static'
import type { Vault, VaultEvent } from './vault.ts'

export const APP_NAME = 'jobvault'

export function createApp(vault: Vault, opts: { webDir: string; version: string }) {
  const app = new Hono()

  app.get('/api/health', (c) => c.json({ app: APP_NAME, version: opts.version, root: vault.root }))

  app.get('/api/state', (c) => c.json(vault.snapshot()))

  app.get('/api/events', (c) =>
    streamSSE(c, async (stream) => {
      const queue: VaultEvent[] = []
      let wake: (() => void) | null = null
      const off = vault.subscribe((e) => {
        queue.push(e)
        wake?.()
      })
      stream.onAbort(() => {
        off()
        wake?.()
      })
      await stream.writeSSE({ event: 'hello', data: '{}' })
      while (!stream.aborted) {
        if (queue.length === 0) {
          // 30초마다 살아 있음을 알린다(연결이 끊긴 것을 화면이 알 수 있게)
          await new Promise<void>((resolve) => {
            wake = resolve
            setTimeout(resolve, 30_000)
          })
          wake = null
          if (queue.length === 0 && !stream.aborted) await stream.writeSSE({ event: 'ping', data: '{}' })
          continue
        }
        const e = queue.shift()!
        await stream.writeSSE({ event: e.kind, data: JSON.stringify(e) })
      }
    }),
  )

  // 빌드된 화면
  if (existsSync(opts.webDir)) {
    app.use('/assets/*', serveStatic({ root: opts.webDir }))
    app.use('/fonts/*', serveStatic({ root: opts.webDir }))
    const index = join(opts.webDir, 'index.html')
    app.get('*', (c) => c.html(readFileSync(index, 'utf8')))
  } else {
    app.get('*', (c) => c.text('화면이 아직 빌드되지 않았습니다. ./jobvault 로 실행하면 알아서 빌드합니다.', 503))
  }

  return app
}
