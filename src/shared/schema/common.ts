// 모든 데이터 파일이 함께 쓰는 조각
import { z } from 'zod'

// 기본 오류 문구를 한국어로
z.config(z.locales.ko())

export const SCHEMA_VERSION = 1

export const isoDate = z.iso.date({ error: 'YYYY-MM-DD 형식의 날짜여야 합니다' })
export const isoDateTime = z.iso.datetime({ offset: true, error: 'ISO 8601 시각이어야 합니다(예: 2026-12-05T09:12:00+09:00)' })
export const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM 형식이어야 합니다')
export const webUrl = z.url({ protocol: /^https?$/, error: 'http 또는 https 주소여야 합니다' })
export const nonEmpty = z.string().trim().min(1, '비어 있으면 안 됩니다')

// 누가 마지막으로 바꿨는지: 사람(user), 에이전트(agent:claude-code), 서버나 도구(system)
export const actor = z.string().regex(/^(user|system|agent:[a-z0-9._-]+)$/, 'user, system, agent:<이름> 중 하나여야 합니다')

export const meta = {
  schemaVersion: z.literal(SCHEMA_VERSION),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  updatedBy: actor,
}

export const jobId = z.string().regex(/^J-\d{4,}$/, '공고 id는 J-0001 형식입니다')
export const applicationId = z.string().regex(/^A-\d{4,}$/, '지원 id는 A-0001 형식입니다')
export const resumeId = z.string().regex(/^CV-\d{4,}$/, '이력서 id는 CV-0001 형식입니다')
export const runId = z.string().regex(/^RUN-\d{8}-\d{6}(-\d+)?$/, '실행 id는 RUN-20261205-091200 형식입니다')
export const companyId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '회사 id는 소문자 영문, 숫자, 하이픈입니다(예: soop-medi)')
export const skillName = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '스킬 이름은 소문자 영문, 숫자, 하이픈입니다')

export const coords = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
