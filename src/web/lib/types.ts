// 화면이 쓰는 타입. 규격(zod)에서 타입만 가져온다(화면 번들에 zod를 넣지 않는다)
import type { z } from 'zod'
import type * as s from '../../shared/schema/index.ts'
import type { Issue } from '../../core/check.ts'

export type Job = z.infer<typeof s.job>
export type Company = z.infer<typeof s.company>
export type Application = z.infer<typeof s.application>
export type Run = z.infer<typeof s.run>
export type Resume = z.infer<typeof s.resume>
export type Me = z.infer<typeof s.me>
export type Career = z.infer<typeof s.career>
export type Preferences = z.infer<typeof s.preferences>
export type Watchlist = z.infer<typeof s.watchlist>
export type Sources = z.infer<typeof s.sources>
export type Settings = z.infer<typeof s.settings>
export type { Issue }

export type Singles = {
  me?: Me
  career?: Career
  preferences?: Preferences
  watchlist?: Watchlist
  sources?: Sources
  settings?: Settings
}

export type VaultState = {
  root: string
  jobs: Record<string, Job>
  companies: Record<string, Company>
  applications: Record<string, Application>
  runs: Record<string, Run>
  resumes: Record<string, Resume>
  singles: Singles
  issues: Issue[]
}

// 화면이 열린 뒤 바뀐 것(오늘 화면의 「방금 바뀐 것」)
export type Change = {
  at: number
  collection: string
  id: string
  kind: 'upsert' | 'remove'
  by: string | null
  created: boolean
}
