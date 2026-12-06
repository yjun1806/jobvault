// 수집기(scripts/collect.ts)와 공고 최신화(scripts/refresh.ts)가 사람이 승인한 고친 판만 돌리는지 본다.
// 임시 저장소에 원본과 고친 판을 두고, 각 스크립트가 어느 쪽을 돌렸는지 표시 파일로 확인한다
import { describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as ops from '../src/core/ops.ts'
import { approveLocalSkill, localSkillSha } from '../src/server/healApproval.ts'

const SCRIPTS = join(process.cwd(), 'scripts')
// 돌면 표시 파일에 자기 이름을 남기고 실패로 끝나는 가짜 스크립트
const fake = (who: string) => `require('node:fs').appendFileSync(process.env.MARK, ${JSON.stringify(who)}); console.log(JSON.stringify({ ok: false, step: 'list', message: 'test' }))\n`

function setup() {
  const repo = mkdtempSync(join(tmpdir(), 'jv-collectors-'))
  const skill = join(repo, '.agents', 'skills', 'source-x')
  mkdirSync(join(skill, 'scripts'), { recursive: true })
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: source-x\ndescription: 시험\njobvault:\n  kind: source\n  label: 시험\n---\n')
  const local = join(repo, '.agents', 'skills.local', 'source-x', 'scripts')
  mkdirSync(local, { recursive: true })
  for (const f of ['list.cjs', 'detail.cjs']) {
    writeFileSync(join(skill, 'scripts', f), fake('원본'))
    writeFileSync(join(local, f), fake('고친 판'))
  }
  // 스크립트 이름은 .ts 로 부르므로 같은 내용을 .ts 로도 둔다(CommonJS require 를 쓰려고 .cjs 를 함께 둔다)
  for (const dir of [join(skill, 'scripts'), local]) {
    for (const f of ['list', 'detail']) writeFileSync(join(dir, `${f}.ts`), `import './${f}.cjs'\n`)
  }
  const data = join(repo, 'data')
  ops.initVault(data)
  return { repo, data, mark: join(repo, 'mark.txt') }
}

function run(repo: string, data: string, mark: string, script: string, args: string[]): string {
  spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd: repo, env: { ...process.env, JOBVAULT_DATA: data, MARK: mark }, encoding: 'utf8', timeout: 60_000 })
  return existsSync(mark) ? readFileSync(mark, 'utf8') : ''
}

describe('scripts/collect.ts', () => {
  it('승인 없는 고친 판이 있으면 원본 목록 스크립트를 돌린다', () => {
    const { repo, data, mark } = setup()
    expect(run(repo, data, mark, 'collect.ts', ['--skill', 'source-x', '--', '--q', 'a'])).toBe('원본')
  })

  it('승인한 고친 판은 그쪽을 돌린다', () => {
    const { repo, data, mark } = setup()
    approveLocalSkill(repo, 'source-x', localSkillSha(repo, 'source-x')!)
    expect(run(repo, data, mark, 'collect.ts', ['--skill', 'source-x', '--', '--q', 'a'])).toBe('고친 판')
  })
})

describe('scripts/refresh.ts', () => {
  const addJob = (data: string) => ops.addJob(data, { title: '시험 공고', companyId: 'test-co', companyName: '시험회사', source: { skill: 'source-x', site: '시험', url: 'https://example.com/jobs/1', postingId: '1' } }, 'user').id

  it('승인 없는 고친 판이 있으면 원본 상세 스크립트를 돌린다', () => {
    const { repo, data, mark } = setup()
    const id = addJob(data)
    expect(run(repo, data, mark, 'refresh.ts', ['--ids', id, '--delay', '1'])).toBe('원본')
  })

  it('승인한 고친 판은 그쪽을 돌린다', () => {
    const { repo, data, mark } = setup()
    const id = addJob(data)
    approveLocalSkill(repo, 'source-x', localSkillSha(repo, 'source-x')!)
    expect(run(repo, data, mark, 'refresh.ts', ['--ids', id, '--delay', '1'])).toBe('고친 판')
  })
})
