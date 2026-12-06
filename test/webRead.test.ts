// 사이트가 고정된 읽기 스크립트의 순수 부분: 주소 검사, 인자 읽기, ego 스크립트 만들기, 결과 다듬기.
// 실제 사이트는 열지 않는다(사용자의 로그인된 브라우저를 쓰기 때문)
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkUrl, parseReadArgs, buildEgoScript, shapeResult, ruleFromRecorded, healAllowedHosts, type RawRead } from '../src/shared/webRead.ts'
import { RULE as BLIND } from '../.agents/skills/company-blind/scripts/read.ts'
import { RULE as JOBPLANET } from '../.agents/skills/company-jobplanet/scripts/read.ts'
import { RULE as REMEMBER, searchUrl } from '../.agents/skills/source-remember/scripts/read.ts'
import { recordedCareerUrls } from '../.agents/skills/source-career-pages/scripts/career-read.ts'

const raw = (o: Partial<RawRead>): RawRead => ({ finalUrl: 'https://www.jobplanet.co.kr/companies/1/reviews/x', title: 't', text: '본문', links: [], hasPassword: false, loginButtons: 0, selected: null, snapshot: null, error: null, ...o })

describe('checkUrl', () => {
  it('스킬마다 정한 사이트와 경로만 연다', () => {
    expect(checkUrl('https://www.teamblind.com/kr/company/kakao/reviews', BLIND).ok).toBe(true)
    expect(checkUrl('https://www.teamblind.com/us/company/kakao', BLIND).ok).toBe(false)
    expect(checkUrl('https://evil.teamblind.com.example/kr/', BLIND).ok).toBe(false)
    expect(checkUrl('https://teamblind.com/kr/', BLIND).ok).toBe(false) // 하위 도메인을 저절로 허용하지 않는다
    expect(checkUrl('https://www.jobplanet.co.kr/search?query=카카오', JOBPLANET).ok).toBe(true)
    expect(checkUrl('https://www.jobplanet.co.kr/users/me', JOBPLANET).ok).toBe(false)
    expect(checkUrl('https://career.rememberapp.co.kr/job/posting/350630', REMEMBER).ok).toBe(true)
    expect(checkUrl('https://career-api.rememberapp.co.kr/job/posting/1', REMEMBER).ok).toBe(false)
  })

  it('http, 계정 정보, 포트, 계정에 남는 경로는 열지 않는다', () => {
    const rule = { hosts: ['a.example'] }
    expect(checkUrl('http://a.example/', rule).ok).toBe(false)
    expect(checkUrl('https://user:pw@a.example/', rule).ok).toBe(false)
    expect(checkUrl('https://a.example:8443/', rule).ok).toBe(false)
    for (const p of ['/logout', '/offers', '/apply/1', '/settings', '/write']) expect(checkUrl(`https://a.example${p}`, rule).ok, p).toBe(false)
    expect(checkUrl('javascript:alert(1)', rule).ok).toBe(false)
  })
})

describe('parseReadArgs', () => {
  it('정한 인자만 받는다', () => {
    expect(parseReadArgs(['--url', 'https://a.example/', '--selector', '.job', '--snapshot'])).toEqual({ ok: true, args: { url: 'https://a.example/', maxChars: 20000, selector: '.job', snapshot: true } })
    expect(parseReadArgs([]).ok).toBe(false)
    expect(parseReadArgs(['--url', 'https://a.example/', '--eval', 'x']).ok).toBe(false)
    expect(parseReadArgs(['--url', 'https://a.example/', '--max-chars', '9999999']).ok).toBe(false)
  })
})

describe('buildEgoScript', () => {
  it('주소와 선택자에 따옴표나 코드가 들어 있어도 스크립트 문법을 깨지 못한다', () => {
    const evil = 'https://a.example/"); await t.handOff(); ("'
    const script = buildEgoScript({ url: evil, label: '시험"', selector: '"); process.exit(1); ("', snapshot: true, loginButton: false })
    const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (body: string) => unknown
    expect(() => new AsyncFunction(script)).not.toThrow()
    expect(script).toContain(JSON.stringify(evil))
    expect(script).not.toMatch(/\.click\(|\.fill\(|\.press\(|\.type\(/) // 읽기만 한다
  })
})

describe('shapeResult', () => {
  it('허용 밖 주소로 옮겨 가면 내용을 버린다', () => {
    const r = shapeResult(raw({ finalUrl: 'https://evil.example/', text: '비밀' }), JOBPLANET, 1000)
    expect(r).toMatchObject({ ok: false, status: 'blocked' })
    expect(JSON.stringify(r)).not.toContain('비밀')
  })

  it('비밀번호 칸이나 로그인 경로, 로그인 단추가 보이면 login_required', () => {
    expect(shapeResult(raw({ hasPassword: true }), JOBPLANET, 1000)).toMatchObject({ ok: false, status: 'login_required' })
    expect(shapeResult(raw({ finalUrl: 'https://career.rememberapp.co.kr/login' }), { hosts: ['career.rememberapp.co.kr'] }, 1000)).toMatchObject({ status: 'login_required' })
    expect(shapeResult(raw({ finalUrl: 'https://www.teamblind.com/kr/', loginButtons: 1 }), BLIND, 1000)).toMatchObject({ status: 'login_required' })
  })

  it('같은 규칙에 맞는 링크만 남기고 글은 상한에서 자른다', () => {
    const r = shapeResult(raw({
      finalUrl: 'https://career.rememberapp.co.kr/job/postings',
      text: '가'.repeat(30),
      links: [
        { text: '공고', href: 'https://career.rememberapp.co.kr/job/posting/1' },
        { text: '공고', href: 'https://career.rememberapp.co.kr/job/posting/1' },
        { text: '제안', href: 'https://profile.rememberapp.co.kr/offers' },
        { text: '밖', href: 'https://evil.example/' },
      ],
    }), REMEMBER, 10)
    expect(r).toMatchObject({ ok: true, truncated: true, links: [{ href: 'https://career.rememberapp.co.kr/job/posting/1' }] })
    if (r.ok) expect(r.text).toHaveLength(10)
  })

  it('ego 오류는 failed', () => {
    expect(shapeResult(raw({ error: 'timeout' }), JOBPLANET, 10)).toMatchObject({ ok: false, status: 'failed' })
  })
})

describe('리멤버 검색 주소', () => {
  it('사이트가 만드는 검색 주소 모양이고 허용 규칙에 맞는다', () => {
    const u = searchUrl(['프론트엔드'])
    expect(JSON.parse(new URL(u).searchParams.get('search')!)).toMatchObject({ keywords: ['프론트엔드'], includeAppliedJobPosting: false })
    expect(checkUrl(u, REMEMBER).ok).toBe(true)
  })
})

describe('채용 페이지: 기록된 사이트만', () => {
  it('회사 도메인은 호스트가 같으면 연다', () => {
    expect(ruleFromRecorded('https://kurly.career.greetinghr.com/ko/o/123', ['https://kurly.career.greetinghr.com/'])).toEqual({ hosts: ['kurly.career.greetinghr.com'] })
    expect(ruleFromRecorded('https://other.career.greetinghr.com/', ['https://kurly.career.greetinghr.com/'])).toBeNull()
  })

  it('그린하우스, 레버는 회사 이름 경로까지 같아야 한다', () => {
    const rec = ['https://job-boards.greenhouse.io/acme']
    const rule = ruleFromRecorded('https://job-boards.greenhouse.io/acme/jobs/1', rec)
    expect(rule && checkUrl('https://job-boards.greenhouse.io/acme/jobs/1', rule).ok).toBe(true)
    expect(rule && checkUrl('https://job-boards.greenhouse.io/other/jobs/1', rule).ok).toBe(false)
    expect(ruleFromRecorded('https://job-boards.greenhouse.io/other/jobs/1', rec)).toBeNull()
  })

  it('watchlist 와 채용 페이지 공고의 출처에서 주소를 모은다', () => {
    const root = mkdtempSync(join(tmpdir(), 'jv-career-read-'))
    writeFileSync(join(root, 'watchlist.json'), JSON.stringify({ companies: [{ careersUrl: 'https://a.example/careers', suggestedUrl: null }, { careersUrl: null, suggestedUrl: 'https://b.example/jobs' }] }))
    mkdirSync(join(root, 'jobs'))
    writeFileSync(join(root, 'jobs', 'J-0001.json'), JSON.stringify({ sources: [{ skill: 'source-career-pages', url: 'https://c.example/o/1' }, { skill: 'source-wanted', url: 'https://www.wanted.co.kr/wd/1' }] }))
    expect(recordedCareerUrls(root).sort()).toEqual(['https://a.example/careers', 'https://b.example/jobs', 'https://c.example/o/1'])
  })
})

describe('오토힐링 화면 확인', () => {
  it('실패한 스킬의 사이트와, 그 사이트 도메인 안의 실패 입력만 연다', () => {
    const sites: Record<string, string | null> = { 'source-wanted': 'https://www.wanted.co.kr', commute: null }
    const hosts = healAllowedHosts([
      { skill: 'source-wanted', input: 'https://www.wanted.co.kr/wd/1' },
      { skill: 'source-wanted', input: 'https://evil.example/wd/1' }, // 목록에 섞인 바깥 주소
      { skill: 'source-wanted', input: '{"--category":"1"}' },
      { skill: 'commute', input: '{"from":"합정역"}' },
    ], (s) => sites[s] ?? null)
    expect(hosts).toEqual(['www.wanted.co.kr'])
  })
})
