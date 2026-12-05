// 공고 하나. 같은 공고가 여러 사이트에 있으면 sources에 출처를 여러 개 둔다
import { z } from 'zod'
import { meta, nonEmpty, isoDate, isoDateTime, webUrl, jobId, companyId, runId, skillName, coords } from './common.ts'

export const jobSource = z.strictObject({
  skill: skillName, // 이 출처를 찾은 스킬(source-wanted 등)
  site: nonEmpty, // 화면에 보일 사이트 이름(원티드 등)
  url: webUrl,
  postingId: z.string().nullable(), // 사이트 안 공고 번호
  foundAt: isoDateTime,
  lastSeenAt: isoDateTime,
  open: z.boolean(),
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
  requirements: z.array(nonEmpty),
  preferred: z.array(nonEmpty),
  deadline: z.strictObject({
    date: isoDate.nullable(),
    rolling: z.boolean(), // 상시 채용
  }),
  triage: z.enum(['new', 'interested', 'later', 'skipped']),
  note: z.string(),
  fit: fit.nullable(),
  runId: runId.nullable(),
  possibleDuplicateOf: z.array(jobId),
  mergedInto: jobId.nullable(),
})

export type Job = z.infer<typeof job>
export type JobSource = z.infer<typeof jobSource>
