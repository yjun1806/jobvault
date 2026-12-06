// 조사가 끝났을 때 macOS 알림을 보낸다(설정의 notify가 꺼져 있거나 macOS가 아니면 보내지 않는다)
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as s from '../shared/schema/index.ts'
import { abs } from '../core/store.ts'
import { notificationText, notifyArgs, summarizeRun } from '../core/notify.ts'

function notifyOn(root: string): boolean {
  try {
    const p = abs(root, 'settings.json')
    if (!existsSync(p)) return true
    const r = s.settings.safeParse(JSON.parse(readFileSync(p, 'utf8')))
    return r.success ? r.data.notify : true
  } catch {
    return true
  }
}

function readJobs(root: string) {
  const dir = abs(root, 'jobs')
  if (!existsSync(dir)) return []
  const out: s.Job[] = []
  for (const f of readdirSync(dir).filter((x) => /^J-\d{4,}\.json$/.test(x))) {
    try {
      const r = s.job.safeParse(JSON.parse(readFileSync(join(dir, f), 'utf8')))
      if (r.success) out.push(r.data)
    } catch { /* 읽지 못한 파일은 세지 않는다 */ }
  }
  return out
}

// newIssues: 이번 실행이 새로 만든 검사 오류 수(check-failed 일 때 알림에 붙는다)
export function notifyRunEnd(root: string, runId: string, status: s.Run['status'], newIssues = 0): void {
  if (process.platform !== 'darwin' || status === 'stopped') return
  try {
    if (!notifyOn(root)) return
    const run = s.run.parse(JSON.parse(readFileSync(abs(root, `runs/${runId}.json`), 'utf8')))
    const kind = status === 'done' || status === 'check-failed' ? status : 'failed'
    const text = notificationText(run.task, kind, summarizeRun(readJobs(root), runId, run.steps), newIssues)
    if (!text) return
    execFile('osascript', notifyArgs(text), { timeout: 10_000 }, () => { /* 알림을 못 보내도 조사에는 영향이 없다 */ })
  } catch { /* 알림 실패는 무시 */ }
}
