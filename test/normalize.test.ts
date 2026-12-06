import { describe, expect, it } from 'vitest'
import { normalizeUrl, normalizeTitle, similarTitles, sameTitle } from '../src/core/normalize.ts'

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

describe('괄호 안 팀, 직군으로 같은 공고 가르기', () => {
  it('팀이나 직군이 다르면 같은 공고로 합치지 않고 후보로도 올리지 않는다', () => {
    expect(sameTitle('[운영솔루션실]Product Engineer', '[탐색플랫폼실]Product Engineer', '한국신용데이터')).toBe(false)
    expect(similarTitles('[운영솔루션실]Product Engineer', '[탐색플랫폼실]Product Engineer', '한국신용데이터')).toBe(false)
    expect(sameTitle('Software Engineer(Backend based)', 'Software Engineer (Frontend Based)', '메이크스타')).toBe(false)
  })
  it('한쪽에만 붙은 회사 이름, 서비스 이름, 연차는 막지 않는다', () => {
    expect(sameTitle('[롯데이노베이트] 웹서비스 개발(SI 2팀)', '웹서비스 개발 (SI 2팀)', '롯데이노베이트')).toBe(true)
    expect(sameTitle('[토스] Node.js Developer (자동화)', 'Node.js Developer (자동화)', '비바리퍼블리카')).toBe(true)
    expect(sameTitle('Product Engineer(3~5년차)', 'Product Engineer', '팀매버릭스')).toBe(true)
  })
  it('양쪽 괄호에 회사 이름의 다른 꼴(「[토스]」와 「[토스뱅크]」)이 붙어도 회사 이름이면 막지 않는다', () => {
    expect(sameTitle('[토스] Server Developer', '[토스뱅크] Server Developer', '토스뱅크')).toBe(true)
  })
  it('SWE 줄임말을 푼다', () => {
    expect(sameTitle('Software Engineer (Frontend Based)', 'SWE (Frontend Based)', '메이크스타')).toBe(true)
  })
  it('직무명을 괄호에 넣은 홍보형 제목은 후보로 올린다', () => {
    expect(similarTitles('Product Engineer(3~5년차)', '커머스를 혁신할 5번째 팀원을 찾습니다(Product Engineer)', '팀매버릭스')).toBe(true)
  })
})

describe('연차와 고용 형태로 같은 공고 가르기', () => {
  it('시니어와 주니어처럼 등급 낱말이 다르면 같은 공고가 아니고, 후보로만 올린다', () => {
    expect(sameTitle('시니어 백엔드 개발자', '주니어 백엔드 개발자')).toBe(false)
    expect(similarTitles('시니어 백엔드 개발자', '주니어 백엔드 개발자')).toBe(true)
    expect(sameTitle('Senior Frontend Engineer', 'Jr. Frontend Engineer')).toBe(false)
    expect(sameTitle('[신입] 백엔드 개발자', '[리드] 백엔드 개발자')).toBe(false)
  })
  it('한쪽에만 등급 낱말이 있어도 같은 공고가 아니고, 후보로만 올린다', () => {
    expect(sameTitle('백엔드 개발자', '시니어 백엔드 개발자')).toBe(false)
    expect(similarTitles('백엔드 개발자', '시니어 백엔드 개발자')).toBe(true)
    expect(sameTitle('Product Engineer', 'Product Engineer (Senior)')).toBe(false)
  })
  it('같은 등급을 한글과 영문으로 쓴 것은 같다', () => {
    expect(sameTitle('시니어 백엔드 개발자', 'Sr. 백엔드 개발자')).toBe(true)
    expect(sameTitle('Senior Backend Engineer', '시니어 백엔드 엔지니어')).toBe(false) // 직무명 글자가 달라 합치지는 않는다
    expect(similarTitles('Senior Backend Engineer', '시니어 백엔드 엔지니어')).toBe(true)
  })
  it('인턴, 계약직, 파트타임은 정규직과 다른 공고다', () => {
    expect(sameTitle('백엔드 개발 인턴', '백엔드 개발')).toBe(false)
    expect(sameTitle('[인턴] 백엔드 개발자', '[정규직] 백엔드 개발자')).toBe(false)
    expect(sameTitle('[계약직] 백엔드 개발자', '[정규직] 백엔드 개발자')).toBe(false)
    expect(sameTitle('백엔드 개발자 (파트타임)', '백엔드 개발자')).toBe(false)
    expect(similarTitles('[인턴] 백엔드 개발자', '[정규직] 백엔드 개발자')).toBe(true)
  })
  it('정규직 표기는 한쪽에만 있어도 막지 않는다(적지 않은 공고는 대개 정규직이다)', () => {
    expect(sameTitle('[정규직] 백엔드 개발자', '백엔드 개발자')).toBe(true)
  })
  it('경력 머리말과 숫자 연차 범위만 다른 것은 같은 공고다', () => {
    expect(sameTitle('[경력] 백엔드 개발자 (5년 이상)', '백엔드 개발자 (3~5년차)')).toBe(true)
  })
  it('SRE, DSR 같은 낱말은 sr로 잘리지 않는다', () => {
    expect(normalizeTitle('SRE')).toBe('sre')
    expect(normalizeTitle('DSR 엔지니어')).toBe('dsr엔지니어')
    expect(sameTitle('SRE', 'E')).toBe(false)
    expect(sameTitle('Jr. Backend', 'JRE Backend')).toBe(false)
  })
})
