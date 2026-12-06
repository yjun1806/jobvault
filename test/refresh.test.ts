import { describe, expect, it } from 'vitest'
import { fingerprint, changedLabels, deadlineOf, isClosed } from '../src/core/refresh.ts'

describe('fingerprint, changedLabels', () => {
  it('상세 스크립트가 나중에 내기 시작한 전형 칸은 바뀐 것으로 보지 않고, 그 뒤에 달라지면 전형이 바뀐 것으로 본다', () => {
    const before = { title: '백엔드', requirements: ['Java'] }
    const after = { ...before, hiringText: '서류 > 과제 > 면접', hiringHints: [] }
    expect(changedLabels(fingerprint(before), fingerprint(after))).toEqual([])
    expect(changedLabels(fingerprint(after), fingerprint({ ...after, hiringText: '서류 > 코딩 테스트 > 면접' }))).toEqual(['전형'])
  })

  const a = { ok: true, url: 'u', title: '프론트엔드', deadline: { date: '2026-12-20', rolling: false }, requirements: ['React 2년'], datePosted: '2026-12-01' }
  it('같은 내용이면 같은 지문이고, 게시일과 주소는 보지 않는다', () => {
    expect(fingerprint(a)).toBe(fingerprint({ ...a, url: 'v', datePosted: '2026-12-05' }))
  })
  it('바뀐 칸을 화면 이름으로 알려 준다', () => {
    const b = { ...a, deadline: { date: '2026-12-31', rolling: false }, requirements: ['React 3년'] }
    expect(changedLabels(fingerprint(a), fingerprint(b))).toEqual(['마감일', '자격 요건'])
  })
  it('사람인처럼 fields 안에 묶인 칸도 펼쳐 비교한다', () => {
    const x = { title: 't', fields: { 마감일: '2026.12.19 23:59', 급여: '면접 후 결정' } }
    const y = { title: 't', fields: { 마감일: '2026.12.19 23:59', 급여: '4,000만 원' } }
    expect(changedLabels(fingerprint(x), fingerprint(y))).toEqual(['연봉'])
  })
})

describe('deadlineOf, isClosed', () => {
  it('사이트마다 다른 마감일 꼴을 읽는다', () => {
    expect(deadlineOf({ deadline: { date: null, rolling: true } })).toEqual({ date: null, rolling: true })
    expect(deadlineOf({ fields: { 마감일: '2026.12.19 23:59' } })).toEqual({ date: '2026-12-19', rolling: false })
    expect(deadlineOf({ posting: { validThrough: '2026-12-07T15:00' } })).toEqual({ date: '2026-12-07', rolling: false })
    expect(deadlineOf({ fields: { 접수기간: '2026.12.04 ~ 2026.12.18' } })).toEqual({ date: '2026-12-18', rolling: false })
    expect(deadlineOf({ fields: { 마감일: '상시채용' } })).toEqual({ date: null, rolling: true })
    expect(deadlineOf({ title: 'x' })).toBeNull()
  })
  it('사이트가 마감이라 하거나 마감일이 지났으면 마감이다', () => {
    expect(isClosed({ closed: true })).toBe(true)
    expect(isClosed({ deadline: { date: '2026-12-01', rolling: false } }, '2026-12-05')).toBe(true)
    expect(isClosed({ deadline: { date: '2026-12-05', rolling: false } }, '2026-12-05')).toBe(false)
  })
})
