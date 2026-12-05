// 지원 하나. 낸 서류는 data/applications/A-0001/ 폴더에 사본으로 둔다
import { z } from 'zod'
import { meta, nonEmpty, isoDate, isoDateTime, applicationId, jobId, companyId, resumeId } from './common.ts'

export const stages = ['preparing', 'applied', 'screening', 'assignment', 'interview', 'offer', 'closed'] as const

export const application = z.strictObject({
  ...meta,
  id: applicationId,
  jobId: jobId.nullable(), // 공고 없이 들어간 지원(추천 등)이면 null
  companyId,
  title: nonEmpty,
  stage: z.enum(stages),
  stageNote: z.string(), // 2차 면접 등
  appliedAt: isoDate.nullable(),
  channel: z.string().nullable(),
  contact: z.string().nullable(),
  expectedSalary: z.string().nullable(),
  documents: z.array(z.strictObject({
    kind: z.enum(['resume', 'portfolio', 'cover-letter', 'answer', 'other']),
    label: nonEmpty,
    resumeId: resumeId.nullable(),
    file: z.string().regex(/^[^/\\]+$/, '지원 폴더 안의 파일 이름만 씁니다').nullable(),
    submittedAt: isoDate,
  })),
  events: z.array(z.strictObject({
    at: isoDateTime,
    title: nonEmpty,
    note: z.string(),
    tone: z.enum(['neutral', 'info', 'success', 'warning', 'danger']),
  })),
  next: z.strictObject({
    what: nonEmpty,
    due: isoDate.nullable(),
  }).nullable(),
  result: z.strictObject({
    outcome: z.enum(['rejected', 'withdrawn', 'offer-accepted', 'offer-declined', 'no-response']),
    at: isoDate,
    stageReached: z.enum(stages),
    reason: z.string(),
    offer: z.string().nullable(),
  }).nullable(),
  retro: z.strictObject({
    worked: z.array(nonEmpty),
    improve: z.array(nonEmpty),
    lessons: z.array(nonEmpty),
  }).nullable(),
})

export type Application = z.infer<typeof application>
