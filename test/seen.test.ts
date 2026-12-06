import { beforeEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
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
    const path = join(root, 'seen.jsonl')
    const item = JSON.parse(readFileSync(path, 'utf8').trim())
    item.at = new Date(Date.now() - 31 * 24 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, '+00:00')
    writeFileSync(path, JSON.stringify(item) + '\n')
    expect(filterSeen(root, [{ url: url(6) }]).fresh).toHaveLength(1)
  })

  it('주소가 없는 목록은 받지 않는다', () => {
    expect(() => filterSeen(root, [{ title: 'x' } as unknown as { url: string }])).toThrow()
  })
})

describe('seen.jsonl', () => {
  const add = (n: number, reason: 'mismatch' | 'closed' = 'mismatch') => addSeen(root, [{ url: url(n), skill: 'source-wanted', reason }], by)
  const lines = () => readFileSync(join(root, 'seen.jsonl'), 'utf8').trim().split('\n')

  it('한 줄씩 덧붙이고, 같은 주소는 뒤 줄이 이긴다', () => {
    add(10, 'mismatch')
    add(11)
    add(10, 'closed')
    expect(lines()).toHaveLength(3)
    expect(filterSeen(root, [{ url: url(10) }]).known[0]).toMatchObject({ why: 'closed' })
  })

  it('깨진 줄은 건너뛰고, 검사는 경고로 알리고, 다음에 뺄 때 정리한다', () => {
    add(12)
    writeFileSync(join(root, 'seen.jsonl'), readFileSync(join(root, 'seen.jsonl'), 'utf8') + '{"key":\n')
    expect(filterSeen(root, [{ url: url(12) }]).fresh).toHaveLength(0)
    expect(check(root).issues.filter((i) => i.file === 'seen.jsonl').map((i) => i.level)).toEqual(['warning'])
    add(13)
    expect(lines()).toHaveLength(2)
    expect(check(root).issues.filter((i) => i.file === 'seen.jsonl')).toEqual([])
  })

  it('지난 줄이 많아지면 남길 것만으로 다시 쓴다', () => {
    for (let n = 0; n < 210; n++) add(100) // 같은 주소를 거듭 빼면 옛 줄이 쌓인다
    expect(lines().length).toBeLessThan(210)
    expect(filterSeen(root, [{ url: url(100) }]).fresh).toHaveLength(0)
  })

  it('예전 판의 seen.json 을 옮긴다', () => {
    const at = new Date().toISOString().replace(/\.\d+Z$/, '+00:00')
    const legacyItem = { key: 'https://www.wanted.co.kr/wd/300', url: url(300), skill: 'source-wanted', title: '', reason: 'mismatch', note: '', at, prefsKey: null }
    writeFileSync(join(root, 'seen.json'), JSON.stringify({ schemaVersion: 1, createdAt: at, updatedAt: at, updatedBy: by, items: [legacyItem] }))
    // 옮기기 전에도 읽힌다(prefsKey가 달라 다시 볼 대상이지만 파일은 읽는다)
    expect(check(root).issues.filter((i) => i.level === 'error')).toEqual([])
    ops.initVault(root)
    expect(existsSync(join(root, 'seen.json'))).toBe(false)
    expect(JSON.parse(lines()[0]!)).toMatchObject({ url: url(300) })
  })
})
