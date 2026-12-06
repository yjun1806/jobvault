// 나, 이력, 찾는 조건, 이력서 판
import { z } from 'zod'
import { meta, nonEmpty, yearMonth, coords, resumeId, isoDate, webUrl } from './common.ts'

export const me = z.strictObject({
  ...meta,
  name: nonEmpty,
  stage: z.enum(['new', 'experienced', 'returning']),
  years: z.int().min(0).max(60),
  headline: z.string(),
  skills: z.array(nonEmpty),
})

const period = z.strictObject({
  start: yearMonth,
  end: yearMonth.nullable(), // null = 지금까지
})

export const career = z.strictObject({
  ...meta,
  education: z.array(z.strictObject({
    school: nonEmpty,
    major: z.string(),
    degree: z.string(),
    period,
    status: z.enum(['graduated', 'enrolled', 'expected', 'dropped', 'other']),
  })),
  experiences: z.array(z.strictObject({
    company: nonEmpty,
    role: nonEmpty,
    period,
    employment: z.enum(['full-time', 'contract', 'intern', 'part-time', 'freelance', 'other']),
    summary: z.string(),
    achievements: z.array(nonEmpty),
    skills: z.array(nonEmpty),
  })),
  projects: z.array(z.strictObject({
    name: nonEmpty,
    period: period.nullable(),
    kind: z.enum(['personal', 'team', 'school', 'work', 'open-source', 'other']),
    summary: z.string(),
    achievements: z.array(nonEmpty),
    skills: z.array(nonEmpty),
    url: webUrl.nullable(),
  })),
  certifications: z.array(z.strictObject({
    name: nonEmpty,
    issuedAt: yearMonth.nullable(),
  })),
})

export const preferences = z.strictObject({
  ...meta,
  roles: z.array(nonEmpty).min(1, '찾을 직무를 하나 이상 적어 주세요'),
  experienceRange: z.strictObject({
    min: z.int().min(0),
    max: z.int().min(0),
    includeAny: z.boolean(), // 경력 무관 공고도 넣을지
  }).refine((r) => r.min <= r.max, '경력 범위의 최소가 최대보다 큽니다'),
  skills: z.array(nonEmpty),
  locations: z.array(nonEmpty),
  remote: z.enum(['any', 'prefer', 'only']),
  employmentTypes: z.array(z.enum(['full-time', 'contract', 'intern', 'part-time', 'freelance'])).min(1),
  salaryMin: z.int().min(0).nullable(), // 만 원 단위
  avoid: z.array(nonEmpty),
  commute: z.strictObject({
    from: nonEmpty, // 역 이름 수준
    fromCoords: coords.nullable(),
    maxMinutes: z.int().min(5).max(300),
    mode: z.enum(['transit', 'car']),
  }),
})

export const resume = z.strictObject({
  ...meta,
  id: resumeId,
  label: nonEmpty,
  date: isoDate,
  isSource: z.boolean(), // 이력의 원천이 되는 기본 이력서인지
  file: z.string().regex(/^[^/\\]+$/, '같은 폴더 안의 파일 이름만 씁니다').nullable(),
  note: z.string(),
})
