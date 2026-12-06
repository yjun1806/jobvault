import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordFailure, healTargets, overrides, sha } from '../src/core/heal.ts'

let repo: string
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'jv-heal-'))
  mkdirSync(join(repo, '.agents', 'skills', 'source-x', 'scripts'), { recursive: true })
  writeFileSync(join(repo, '.agents', 'skills', 'source-x', 'scripts', 'detail.ts'), 'original')
})

describe('오토힐링 기록', () => {
  it('실행에서 난 고장 신호를 스킬, 파일별로 묶고, 고친 뒤의 실패만 다시 센다', () => {
    recordFailure(repo, { skill: 'source-x', script: 'detail.ts', kind: 'failed', step: 'read-detail', message: '제목 없음', input: 'https://a', runId: 'RUN-1' })
    recordFailure(repo, { skill: 'source-x', script: 'detail.ts', kind: 'degraded', step: 'read-detail', message: '본문 빔', input: 'https://b', runId: 'RUN-1' })
    recordFailure(repo, { skill: 'source-x', script: 'list.ts', kind: 'failed', step: 'list', message: '다른 실행', input: null, runId: 'RUN-2' })
    const t = healTargets(repo, { runId: 'RUN-1' })
    expect(t).toHaveLength(1)
    expect(t[0]).toMatchObject({ skill: 'source-x', script: 'detail.ts', count: 2, kinds: ['failed', 'degraded'] })
    expect(t[0]!.sample.input).toBe('https://b')

    // 고친 판과 기록이 생기면 그 전의 실패는 고칠 것에서 빠진다
    mkdirSync(join(repo, '.agents', 'skills.local', 'source-x', 'scripts'), { recursive: true })
    writeFileSync(join(repo, '.agents', 'skills.local', 'source-x', 'scripts', 'detail.ts'), 'fixed')
    writeFileSync(join(repo, '.agents', 'skills.local', 'source-x', 'heal.json'), JSON.stringify({ records: [{ file: 'detail.ts', originalSha: sha('original'), healedAt: new Date(Date.now() + 1000).toISOString(), symptom: 's', cause: 'c' }] }))
    expect(healTargets(repo, { runId: 'RUN-1' })).toHaveLength(0)
  })

  it('원본이 고친 뒤에 바뀌었는지, 고친 판이 원본과 같은지 알려 준다', () => {
    mkdirSync(join(repo, '.agents', 'skills.local', 'source-x', 'scripts'), { recursive: true })
    writeFileSync(join(repo, '.agents', 'skills.local', 'source-x', 'scripts', 'detail.ts'), 'fixed')
    writeFileSync(join(repo, '.agents', 'skills.local', 'source-x', 'heal.json'), JSON.stringify({ records: [{ file: 'detail.ts', originalSha: sha('original'), healedAt: new Date().toISOString(), symptom: 's', cause: 'c' }] }))
    expect(overrides(repo)[0]).toMatchObject({ skill: 'source-x', file: 'detail.ts', originalChanged: false, sameAsOriginal: false })
    writeFileSync(join(repo, '.agents', 'skills', 'source-x', 'scripts', 'detail.ts'), 'fixed')
    expect(overrides(repo)[0]).toMatchObject({ originalChanged: true, sameAsOriginal: true })
  })
})
