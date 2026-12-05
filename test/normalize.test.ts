import { describe, expect, it } from 'vitest'
import { normalizeUrl, normalizeTitle, similarTitles } from '../src/core/normalize.ts'

describe('normalizeUrl', () => {
  it('추적용 쿼리, www, 끝 슬래시, #을 걷어 낸다', () => {
    expect(normalizeUrl('https://www.wanted.co.kr/wd/100001/?utm_source=x&ref=y#top')).toBe('wanted.co.kr/wd/100001')
  })
  it('공고 번호가 든 쿼리는 남긴다', () => {
    expect(normalizeUrl('https://www.coupang.jobs/en/jobs/?gh_jid=123&utm_medium=a')).toBe('coupang.jobs/en/jobs?gh_jid=123')
  })
  it('쿼리 순서가 달라도 같다', () => {
    expect(normalizeUrl('https://a.com/x?b=2&a=1')).toBe(normalizeUrl('https://a.com/x?a=1&b=2'))
  })
  it('주소가 아니면 그대로 둔다', () => {
    expect(normalizeUrl('  not a url ')).toBe('not a url')
  })
})

describe('normalizeTitle', () => {
  it('괄호, 머리말, 경력 표기를 걷어 낸다', () => {
    expect(normalizeTitle('[경력] 프론트엔드 개발자 (React)')).toBe(normalizeTitle('프론트엔드 개발자'))
    expect(normalizeTitle('백엔드 개발자 (3년 이상)')).toBe(normalizeTitle('백엔드 개발자'))
  })
})

describe('similarTitles', () => {
  it('영문과 한글 직무명을 같은 뜻으로 본다', () => {
    expect(similarTitles('Frontend Engineer', '프론트엔드 개발자')).toBe(true)
    expect(similarTitles('Front-end Developer', '프론트엔드 엔지니어')).toBe(true)
  })
  it('다른 직무는 비슷하지 않다', () => {
    expect(similarTitles('프론트엔드 개발자', '백엔드 개발자')).toBe(false)
    expect(similarTitles('iOS 개발자', 'Android 개발자')).toBe(false)
  })
  it('직군 낱말만 겹치는 다른 공고는 비슷하지 않다', () => {
    expect(similarTitles('커머스 주니어 프론트엔드', '풀필먼트 주니어 프론트엔드')).toBe(false)
    expect(similarTitles('결제 백엔드 개발자', '정산 백엔드 개발자')).toBe(false)
  })
  it('직군 낱말에 사업 낱말이 하나 더 붙은 정도는 비슷하다', () => {
    expect(similarTitles('Frontend Engineer', '커머스 프론트엔드 개발자')).toBe(true)
  })
  it('빈 직무명은 비슷하지 않다', () => {
    expect(similarTitles('[경력]', '프론트엔드 개발자')).toBe(false)
  })
})
