// 지켜볼 회사, 조사 소스 설정, 실행 기록, 설정, 규격 판
import { z } from 'zod'
import { meta, nonEmpty, isoDateTime, webUrl, companyId, runId, skillName, SCHEMA_VERSION } from './common.ts'

export const watchlist = z.strictObject({
  ...meta,
  companies: z.array(z.strictObject({
    name: nonEmpty,
    companyId: companyId.nullable(),
    careersUrl: webUrl.nullable(), // 모르면 null. 에이전트가 찾아 채운다
    kind: z.enum(['greeting', 'greenhouse', 'lever', 'own', 'unknown']),
    lastCheckedAt: isoDateTime.nullable(),
  })),
})

export const sources = z.strictObject({
  ...meta,
  skills: z.record(skillName, z.strictObject({
    enabled: z.boolean(),
    lastRunAt: isoDateTime.nullable(),
    login: z.strictObject({
      status: z.enum(['ok', 'login_required', 'unknown']),
      checkedAt: isoDateTime.nullable(),
    }),
  })),
})

export const runStatus = ['running', 'done', 'failed', 'check-failed', 'stopped'] as const

export const run = z.strictObject({
  ...meta,
  id: runId,
  mode: z.enum(['button', 'interactive']),
  agent: z.enum(['claude-code', 'codex', 'other']),
  task: z.enum(['find-jobs', 'research-company', 'import-resume', 'commute', 'other']),
  skills: z.array(skillName),
  status: z.enum(runStatus),
  startedAt: isoDateTime,
  finishedAt: isoDateTime.nullable(),
  steps: z.array(z.strictObject({
    skill: skillName,
    status: z.enum(['pending', 'running', 'done', 'failed', 'skipped']),
    added: z.int().min(0),
    updated: z.int().min(0),
    note: z.string(),
  })),
  errors: z.array(nonEmpty),
})

// 공고 찾기 설정(화면의 공고 찾기 창에서 고른 값이 다음 실행의 기본값이 된다)
export const searchSettings = z.strictObject({
  sort: z.enum(['latest', 'popular']),
  limitPerSite: z.int().min(5).max(50),
})

export const settings = z.strictObject({
  ...meta,
  defaultAgent: z.enum(['claude-code', 'codex']).nullable(),
  browser: z.enum(['ego-lite', 'agent-default']),
  mapSite: z.enum(['naver', 'kakao']),
  theme: z.enum(['system', 'light', 'dark']),
  search: searchSettings.default({ sort: 'latest', limitPerSite: 30 }),
})

export const vaultMarker = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
})

export type Run = z.infer<typeof run>
export type Sources = z.infer<typeof sources>

// 공고 찾기에서 보고 뺀 공고(조건이 안 맞음, 마감). 다음 실행 때 상세를 다시 열지 않게 거른다.
// 찾는 조건이 바뀌거나(prefsAt이 다름) 30일이 지나면 다시 본다
export const seenLog = z.strictObject({
  ...meta,
  items: z.array(z.strictObject({
    key: nonEmpty, // 정규화한 공고 주소
    url: webUrl,
    skill: skillName,
    title: z.string(),
    reason: z.enum(['mismatch', 'closed']),
    note: z.string(),
    at: isoDateTime,
    prefsAt: isoDateTime.nullable(), // 뺄 때의 찾는 조건 판(preferences.updatedAt)
  })),
})

export type SeenLog = z.infer<typeof seenLog>
