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

// 길찾기 경로의 역이나 정류장. 좌표는 지도에 핀을 찍는 데 쓴다
export const commuteStop = z.strictObject({ name: nonEmpty, coords: coords.nullable() })
export const commuteLeg = z.strictObject({
  mode: z.enum(['walk', 'subway', 'bus', 'etc']),
  line: z.string().nullable(), // 2호선, 신분당, 버스 번호. 도보는 null
  minutes: z.int().min(0),
  board: commuteStop.nullable(), // 타는 곳
  alight: commuteStop.nullable(), // 내리는 곳
  exit: commuteStop.nullable().default(null), // 마지막에 내리는 역의 회사 쪽 출구
  path: z.array(z.tuple([z.number(), z.number()])).default([]), // 지도에 그릴 선([경도, 위도]). 지하철은 선로, 걷기는 걷는 길
})

export const commute = z.strictObject({
  minutes: z.int().min(0),
  route: z.string(), // 2호선, 신분당선 갈아타기 1번 등
  via: z.enum(['naver', 'kakao', 'estimate', 'manual']),
  mode: z.enum(['transit', 'car']),
  from: nonEmpty,
  basis: z.string(), // 평일 08:30 출발 등
  measuredAt: isoDate,
  legs: z.array(commuteLeg).default([]), // 「최적」 경로의 구간 차례대로. 비어 있으면 시간만 잰 것
  url: webUrl.nullable().default(null), // 네이버 지도 길찾기 주소
})

export const researchEntry = z.strictObject({
  at: isoDateTime,
  status: z.enum(['ok', 'not-found', 'login-required', 'failed']),
  note: z.string(), // 이 소스에서 읽은 것의 요약(평점, 리뷰 흐름 등). 판정의 재료
  failures: z.int().min(0).default(0), // 연달아 실패한 수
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
  // 확인된 복지와 근무 조건을 항목 하나에 하나씩 짧게(「주 1회 재택」, 「연 120만 원 성장지원 포인트」). 장점(pros)에는 넣지 않는다
  benefits: z.array(nonEmpty).default([]),
  pros: z.array(nonEmpty),
  cons: z.array(nonEmpty),
  askInInterview: z.array(nonEmpty),
  commute: commute.nullable(),
  sources: z.array(companySource),
  researchedAt: isoDateTime.nullable(),
  // 회사 소스(company-blind 등)마다 언제 조사했고 무엇을 읽었는지. 판정을 다시 쓸 때 소스별 메모를 모두 읽고 합친다.
  // jv company research 로만 쓴다(소스 하나씩 합친다)
  research: z.record(skillName, researchEntry).default({}),
})

export type Company = z.infer<typeof company>
export type ResearchEntry = z.infer<typeof researchEntry>
