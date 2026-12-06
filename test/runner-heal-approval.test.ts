import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { skillScript, approveLocalSkill, localSkillSha, localOverrides, revokeLocalSkill, ApprovalMismatch } from '../src/server/healApproval.ts'

function repo() {
  const r = mkdtempSync(join(tmpdir(), 'jv-heal-'))
  mkdirSync(join(r, '.agents', 'skills', 'source-x', 'scripts'), { recursive: true })
  writeFileSync(join(r, '.agents', 'skills', 'source-x', 'scripts', 'list.ts'), 'console.log("원본")\n')
  return r
}
const local = (r: string, file = 'list.ts') => join(r, '.agents', 'skills.local', 'source-x', 'scripts', file)
const orig = (r: string) => join(r, '.agents', 'skills', 'source-x', 'scripts', 'list.ts')
function heal(r: string, text = 'console.log("고친 판")\n') {
  mkdirSync(join(r, '.agents', 'skills.local', 'source-x', 'scripts'), { recursive: true })
  writeFileSync(local(r), text)
}

describe('고친 판 승인', () => {
  it('승인하기 전에는 고친 판이 있어도 원본을 돌린다', () => {
    const r = repo()
    heal(r)
    expect(skillScript(r, 'source-x', 'scripts/list.ts')).toBe(orig(r))
  })

  it('사람이 본 지문으로 승인하면 고친 판을 돌린다', () => {
    const r = repo()
    heal(r)
    const sha = localSkillSha(r, 'source-x')!
    approveLocalSkill(r, 'source-x', sha)
    expect(skillScript(r, 'source-x', 'scripts/list.ts')).toBe(local(r))
    expect(localOverrides(r)[0]).toMatchObject({ skill: 'source-x', approved: true, changedSinceApproval: false })
  })

  it('승인 뒤에 한 글자라도 바뀌면 다시 원본으로 돌아간다(같은 폴더의 다른 파일 포함)', () => {
    const r = repo()
    heal(r)
    approveLocalSkill(r, 'source-x', localSkillSha(r, 'source-x')!)
    writeFileSync(local(r, 'lib.ts'), 'export const x = 1\n')
    expect(skillScript(r, 'source-x', 'scripts/list.ts')).toBe(orig(r))
    expect(localOverrides(r)[0]).toMatchObject({ approved: false, changedSinceApproval: true })
  })

  it('보고 있던 지문과 지금 지문이 다르면 승인하지 않는다', () => {
    const r = repo()
    heal(r)
    const seen = localSkillSha(r, 'source-x')!
    heal(r, 'console.log("몰래 바꿈")\n')
    expect(() => approveLocalSkill(r, 'source-x', seen)).toThrow(ApprovalMismatch)
  })

  it('heal.ts done 이 남기는 기록(heal.json, .patch)은 지문에 들지 않는다', () => {
    const r = repo()
    heal(r)
    const sha = localSkillSha(r, 'source-x')
    writeFileSync(join(r, '.agents', 'skills.local', 'source-x', 'heal.json'), '{}')
    writeFileSync(join(r, '.agents', 'skills.local', 'source-x', 'list.patch'), 'diff')
    expect(localSkillSha(r, 'source-x')).toBe(sha)
  })

  it('바로 가기(심볼릭 링크)가 든 고친 판은 승인할 수 없다', () => {
    const r = repo()
    heal(r)
    symlinkSync('/etc/hosts', local(r, 'hosts.ts'))
    expect(localSkillSha(r, 'source-x')).toBeNull()
    expect(() => approveLocalSkill(r, 'source-x', 'a'.repeat(64))).toThrow(ApprovalMismatch)
  })

  it('승인을 거두면 원본으로 돌아간다', () => {
    const r = repo()
    heal(r)
    approveLocalSkill(r, 'source-x', localSkillSha(r, 'source-x')!)
    revokeLocalSkill(r, 'source-x')
    expect(skillScript(r, 'source-x', 'scripts/list.ts')).toBe(orig(r))
  })

  it('스킬 폴더 밖 경로는 돌리지 않는다', () => {
    const r = repo()
    expect(skillScript(r, 'source-x', '../../../etc/passwd')).toBeNull()
    expect(skillScript(r, '../x', 'scripts/list.ts')).toBeNull()
  })
})
