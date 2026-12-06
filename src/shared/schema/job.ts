// 공고 하나. 같은 공고가 여러 사이트에 있으면 sources에 출처를 여러 개 둔다
import { z } from 'zod'
import { meta, nonEmpty, isoDate, isoDateTime, webUrl, jobId, companyId, runId, skillName, coords } from './common.ts'

// 사이트 안 공고 번호. 빈 글자는 번호가 없는 것(null)으로 읽는다. 예전 데이터에 남은 ""도 이렇게 읽혀 같은 공고의 근거가 되지 않는다
export const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v)
export const postingId = z.preprocess(blankToNull, z.string().nullable())

export const jobSource = z.strictObject({
  skill: skillName, // 이 출처를 찾은 스킬(source-wanted 등)
  site: nonEmpty, // 화면에 보일 사이트 이름(원티드 등)
  url: webUrl,
  postingId,
  foundAt: isoDateTime,
  lastSeenAt: isoDateTime,
  open: z.boolean(),
  // 공고 최신화(scripts/refresh.ts)가 남기는 값. 마지막으로 상세를 다시 읽은 때와, 그때 내용의 지문
  checkedAt: isoDateTime.nullable().default(null),
  fingerprint: z.string().nullable().default(null),
  failures: z.int().min(0).default(0), // 다시 읽기에 연달아 실패한 수. 2번이면 마감으로 본다
})

export const fit = z.strictObject({
  score: z.int().min(0).max(100),
  reasons: z.array(nonEmpty).min(1, '적합도에는 근거가 하나 이상 있어야 합니다'),
  gaps: z.array(nonEmpty),
  scoredAt: isoDateTime,
})

export const job = z.strictObject({
  ...meta,
  id: jobId,
  title: nonEmpty,
  companyId,
  sources: z.array(jobSource).min(1, '출처가 하나 이상 있어야 합니다'),
  employmentType: z.enum(['full-time', 'contract', 'intern', 'part-time', 'freelance', 'unknown']),
  experience: z.strictObject({
    min: z.int().min(0).nullable(),
    max: z.int().min(0).nullable(),
    any: z.boolean(), // 경력 무관
    newGradOk: z.boolean(),
  }),
  location: z.strictObject({
    text: z.string(),
    coords: coords.nullable(),
  }),
  remote: z.enum(['none', 'hybrid', 'remote', 'unknown']),
  salaryText: z.string().nullable(),
  stack: z.array(nonEmpty),
  summary: z.string(),
  // 주요 업무(하는 일)를 원문 그대로 줄마다. null은 아직 읽지 않은 것(이 칸이 생기기 전에 더한 공고). 공고 업데이트가 다시 읽어 채운다
  duties: z.array(nonEmpty).nullable().default(null),
  // 전형: 단계를 원문 차례대로 짧게(「서류 전형」, 「코딩 테스트」, 「과제 전형」, 「1차 면접(기술)」)와,
  // 전형에 대해 적힌 다른 줄(과제 기간, 면접 방식 등) 원문. null은 아직 읽지 않은 것(이 칸이 생기기 전에 더한 공고)
  hiring: z.strictObject({ steps: z.array(nonEmpty), notes: z.array(nonEmpty) }).nullable().default(null),
  requirements: z.array(nonEmpty),
  preferred: z.array(nonEmpty),
  deadline: z.strictObject({
    date: isoDate.nullable(),
    rolling: z.boolean(), // 상시 채용
  }),
  triage: z.enum(['new', 'interested', 'later', 'skipped']),
  // 제외한 이유(화면의 고르기 목록이거나 직접 적은 글). 제외가 아니면 null
  skipReason: z.string().nullable().default(null),
  note: z.string(),
  fit: fit.nullable(),
  runId: runId.nullable(),
  possibleDuplicateOf: z.array(jobId),
  mergedInto: jobId.nullable(),
  // 사용자가 화면에서 이 공고를 마지막으로 연 때. 이보다 뒤에 생겼으면 NEW, 바뀌었으면 UP
  viewedAt: isoDateTime.nullable().default(null),
  // 공고 최신화가 찾은 마지막 변경: 언제, 어느 칸(한글 이름)
  change: z.strictObject({ at: isoDateTime, fields: z.array(nonEmpty), rereadAt: isoDateTime.nullable().default(null) }).nullable().default(null),
})

export type Job = z.infer<typeof job>
export type JobSource = z.infer<typeof jobSource>
