// 회사 하나. 판단 4개(성장성, 평판, 복지, 출퇴근)와 근거, 출처
import { z } from 'zod'
import { meta, nonEmpty, isoDate, isoDateTime, webUrl, companyId, skillName, coords } from './common.ts'

export const companySource = z.strictObject({
  title: nonEmpty,
  url: webUrl,
  accessedAt: isoDate,
  skill: skillName,
})

const verdict = z.strictObject({
  value: z.enum(['good', 'ok', 'weak', 'unknown']),
  why: z.string(),
  sourceUrls: z.array(webUrl),
}).refine((v) => v.value === 'unknown' || v.sourceUrls.length > 0, {
  message: '판단을 내렸으면 근거 출처 주소가 하나 이상 있어야 합니다',
  path: ['sourceUrls'],
})

export const commute = z.strictObject({
  minutes: z.int().min(0),
  route: z.string(), // 2호선, 신분당선 갈아타기 1번 등
  via: z.enum(['naver', 'kakao', 'estimate', 'manual']),
  mode: z.enum(['transit', 'car']),
  from: nonEmpty,
  basis: z.string(), // 평일 08:30 출발 등
  measuredAt: isoDate,
})

export const company = z.strictObject({
  ...meta,
  id: companyId,
  name: nonEmpty,
  aliases: z.array(nonEmpty),
  homepage: webUrl.nullable(),
  industry: z.array(nonEmpty),
  size: z.strictObject({
    employees: z.int().min(0).nullable(),
    asOf: isoDate.nullable(),
  }),
  funding: z.string().nullable(),
  founded: z.int().min(1800).max(2100).nullable(),
  address: z.strictObject({
    text: z.string().nullable(),
    coords: coords.nullable(),
  }),
  summary: z.string(),
  verdicts: z.strictObject({
    growth: verdict,
    reputation: verdict,
    benefits: verdict,
  }),
  pros: z.array(nonEmpty),
  cons: z.array(nonEmpty),
  askInInterview: z.array(nonEmpty),
  commute: commute.nullable(),
  sources: z.array(companySource),
  researchedAt: isoDateTime.nullable(),
})

export type Company = z.infer<typeof company>
