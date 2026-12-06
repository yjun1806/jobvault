import { describe, it, expect } from 'vitest'
import { mismatchReason } from '../src/core/prefilter.ts'

const prefs = { roles: ['백엔드'], experienceRange: { min: 0, max: 5, includeAny: true }, employmentTypes: ['full-time'] } as never

describe('기계 거르기', () => {
  it('마감, 다른 고용 형태, 제목의 인턴, 경력 하한 초과를 뺀다', () => {
    expect(mismatchReason({ closed: true }, '', prefs)?.reason).toBe('closed')
    expect(mismatchReason({ employmentType: 'contract' }, '', prefs)?.note).toBe('고용 형태 계약직')
    expect(mismatchReason({ title: '[인턴]Product Engineer' }, '', prefs)?.note).toBe('인턴 공고')
    expect(mismatchReason({ experience: { min: 7, max: 12, any: false } }, '', prefs)?.note).toBe('경력 7년 이상')
  })
  it('애매하거나 맞는 것은 남긴다', () => {
    expect(mismatchReason({ employmentType: 'full-time', experience: { min: 5, max: 9, any: false } }, '', prefs)).toBeNull()
    expect(mismatchReason({ experience: { min: 10, max: null, any: true } }, '', prefs)).toBeNull()
    expect(mismatchReason({ title: '백엔드 개발자(인턴 경험 우대)' }, '', prefs)).toBeNull()
    expect(mismatchReason({}, '서버 개발자', prefs)).toBeNull()
  })
})
