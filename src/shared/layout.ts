// data/ 폴더의 자리표. 어떤 파일이 어디에 어떤 이름으로 있어야 하는지 한 곳에서 정한다.
// 검사(check), jv 도구, 서버가 모두 이 표를 쓴다.
import type { z } from 'zod'
import * as s from './schema/index.ts'

export type Collection = {
  name: string
  dir: string // data/ 기준
  filePattern: RegExp // 파일 이름 규칙
  idFromFile: (file: string) => string | null // 파일 이름에서 id를 뽑는다. 파일 안 id와 같아야 한다
  schema: z.ZodType
}

const jsonId = (re: RegExp) => (file: string) => re.exec(file)?.[1] ?? null

export const collections: Collection[] = [
  { name: 'jobs', dir: 'jobs', filePattern: /^(J-\d{4,})\.json$/, idFromFile: jsonId(/^(J-\d{4,})\.json$/), schema: s.job },
  { name: 'companies', dir: 'companies', filePattern: /^([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/, idFromFile: jsonId(/^([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/), schema: s.company },
  { name: 'applications', dir: 'applications', filePattern: /^(A-\d{4,})\.json$/, idFromFile: jsonId(/^(A-\d{4,})\.json$/), schema: s.application },
  { name: 'runs', dir: 'runs', filePattern: /^(RUN-\d{8}-\d{6}(?:-\d+)?)\.json$/, idFromFile: jsonId(/^(RUN-\d{8}-\d{6}(?:-\d+)?)\.json$/), schema: s.run },
]

// 한 파일짜리
export const singles: { name: string; path: string; schema: z.ZodType; required: boolean }[] = [
  { name: 'me', path: 'profile/me.json', schema: s.me, required: false },
  { name: 'career', path: 'profile/career.json', schema: s.career, required: false },
  { name: 'preferences', path: 'profile/preferences.json', schema: s.preferences, required: false },
  { name: 'watchlist', path: 'watchlist.json', schema: s.watchlist, required: false },
  { name: 'sources', path: 'sources.json', schema: s.sources, required: false },
  { name: 'settings', path: 'settings.json', schema: s.settings, required: false },
  { name: 'marker', path: '.jobvault', schema: s.vaultMarker, required: true },
]

// 규격 파일이 아니지만 있어도 되는 것
export const allowedExtras: RegExp[] = [
  /^runs\/RUN-\d{8}-\d{6}(-\d+)?\.log$/, // 실행 로그
  /^applications\/A-\d{4,}\/[^/]+$/, // 낸 서류 사본
  /^applications\/A-\d{4,}\/_removed\/[^/]+$/, // 낸 서류에서 뺀 사본(지우지 않고 둔다)
  /^resumes\/CV-\d{4,}\/(?!resume\.json$)[^/]+$/, // 이력서 원본 파일(resume.json은 규격 검사를 받는다)
  /^\.history\//, // 서버가 남기는 이전 판
  /^inbox\/[^/]+\.json$/, // 수집기(scripts/collect.ts)가 읽어 둔 공고 상세의 대기열. jv job add나 jv seen add가 지운다
  /^seen\.jsonl$/, // 보고 뺀 공고(한 줄에 하나). 줄마다 검사는 check 가 따로 한다
  /^seen\.json$/, // 예전 판의 보고 뺀 공고. 서버를 켜거나 다음에 쓸 때 seen.jsonl 로 옮겨진다
  /^\.lock$/, // 쓰기 잠금
  /(^|\/)\.DS_Store$/,
]

export const resumeFile = /^resumes\/(CV-\d{4,})\/resume\.json$/
