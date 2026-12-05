import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as ops from '../src/core/ops.ts'
import { closeOrphanRuns } from '../src/server/runner.ts'

describe('closeOrphanRuns', () => {
  it('버튼으로 시작했는데 에이전트가 없는 실행만 멈춤으로 닫는다', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'jv-orphan-')), 'data')
    ops.initVault(root)
    const button = ops.startRun(root, { mode: 'button', agent: 'claude-code', task: 'find-jobs', skills: [] }, 'system').id
    const closed = closeOrphanRuns(root)
    expect(closed).toEqual([button])
    const run = JSON.parse(readFileSync(join(root, 'runs', `${button}.json`), 'utf8')) as { status: string; errors: string[] }
    expect(run.status).toBe('stopped')
    expect(run.errors[0]).toContain('서버가 꺼지면서')
  })

  it('대화로 띄운 에이전트의 실행은 건드리지 않는다', () => {
    const root = join(mkdtempSync(join(tmpdir(), 'jv-orphan-')), 'data')
    ops.initVault(root)
    ops.startRun(root, { mode: 'interactive', agent: 'claude-code', task: 'find-jobs', skills: [] }, 'agent:claude-code')
    expect(closeOrphanRuns(root)).toEqual([])
  })
})
