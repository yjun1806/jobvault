import { beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import * as ops from '../src/core/ops.ts'
import { filterSeen, addSeen } from '../src/core/seen.ts'
import { check } from '../src/core/check.ts'

let root: string
const by = 'agent:test'
const url = (n: number) => `https://www.wanted.co.kr/wd/${n}`
const prefs = (roles: string[]) => ({
  roles, experienceRange: { min: 0, max: 5, includeAny: true }, skills: [], locations: ['서울'], remote: 'any',
  employmentTypes: ['full-time'], salaryMin: null, avoid: [], commute: { from: '합정역', fromCoords: null, maxMinutes: 70, mode: 'transit' },
})

beforeEach(() => {
  root = join(mkdtempSync(join(tmpdir(), 'jv-seen-')), 'data')
  ops.initVault(root)
  ops.setSingle(root, 'preferences', prefs(['프론트엔드 개발']), 'user')
})

describe('filterSeen', () => {
  it('jobvault에 이미 있는 공고는 주소 꼴이 달라도 거른다', () => {
    ops.addJob(root, { title: '프론트엔드 개발자', companyId: 'noeul-labs', companyName: '노을랩스', source: { skill: 'source-wanted', site: '원티드', url: url(1) } }, by)
    const r = filterSeen(root, [{ url: 'https://wanted.co.kr/wd/1/?utm_source=x' }, { url: url(2) }])
    expect(r.fresh.map((x) => x.url)).toEqual([url(2)])
    expect(r.known).toEqual([{ url: 'https://wanted.co.kr/wd/1/?utm_source=x', why: 'in-jobvault', id: 'J-0001' }])
  })

  it('보고 뺀 공고는 거르고, 한 목록 안의 같은 공고는 한 번만 남긴다', () => {
    addSeen(root, [{ url: url(3), skill: 'source-wanted', title: '시니어', reason: 'mismatch', note: '경력 7년 이상' }], by)
    const r = filterSeen(root, [{ url: url(3) }, { url: url(4) }, { url: url(4) }])
    expect(r.fresh.map((x) => x.url)).toEqual([url(4)])
    expect(r.known[0]).toMatchObject({ why: 'mismatch', note: '경력 7년 이상' })
    expect(check(root).issues.filter((i) => i.level === 'error')).toEqual([])
  })

  it('검색에 쓰는 조건(직무)을 고치면 예전 조건으로 뺀 공고를 다시 본다', () => {
    addSeen(root, [{ url: url(5), skill: 'source-wanted', reason: 'mismatch' }], by)
    ops.setSingle(root, 'preferences', prefs(['백엔드 개발']), 'user')
    expect(filterSeen(root, [{ url: url(5) }]).fresh).toHaveLength(1)
  })

  it('검색에 안 쓰는 조건(출퇴근 한도)만 고치면 뺀 기록을 그대로 쓴다', () => {
    addSeen(root, [{ url: url(7), skill: 'source-wanted', reason: 'mismatch' }], by)
    ops.setSingle(root, 'preferences', { ...prefs(['프론트엔드 개발']), commute: { from: '합정역', fromCoords: null, maxMinutes: 40, mode: 'transit' } }, 'user')
    expect(filterSeen(root, [{ url: url(7) }]).fresh).toHaveLength(0)
  })

  it('30일이 지난 뺀 공고는 다시 본다', () => {
    addSeen(root, [{ url: url(6), skill: 'source-wanted', reason: 'closed' }], by)
    const path = join(root, 'seen.json')
    const doc = JSON.parse(readFileSync(path, 'utf8'))
    doc.items[0].at = new Date(Date.now() - 31 * 24 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, '+00:00')
    writeFileSync(path, JSON.stringify(doc))
    expect(filterSeen(root, [{ url: url(6) }]).fresh).toHaveLength(1)
  })

  it('주소가 없는 목록은 받지 않는다', () => {
    expect(() => filterSeen(root, [{ title: 'x' } as unknown as { url: string }])).toThrow()
  })
})
