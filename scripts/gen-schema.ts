// zod 규격에서 JSON Schema를 만들어 schema/ 에 쓴다. 에이전트가 형식을 확인할 때 읽는다.
//   pnpm schema
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import * as s from '../src/shared/schema/index.ts'
import { jobInput, companyInput, applicationInput } from '../src/core/ops.ts'

const out = join(process.cwd(), 'schema')
mkdirSync(out, { recursive: true })

const targets: Record<string, z.ZodType> = {
  'job.schema.json': s.job,
  'job-input.schema.json': jobInput,
  'company.schema.json': s.company,
  'company-input.schema.json': companyInput,
  'application.schema.json': s.application,
  'application-input.schema.json': applicationInput,
  'me.schema.json': s.me,
  'career.schema.json': s.career,
  'preferences.schema.json': s.preferences,
  'resume.schema.json': s.resume,
  'watchlist.schema.json': s.watchlist,
  'sources.schema.json': s.sources,
  'run.schema.json': s.run,
  'settings.schema.json': s.settings,
  'seen.schema.json': s.seenItem, // seen.jsonl 의 한 줄
}

for (const [file, schema] of Object.entries(targets)) {
  const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' })
  writeFileSync(join(out, file), JSON.stringify(json, null, 2) + '\n')
}
console.log(`schema/ 에 ${Object.keys(targets).length}개를 썼습니다`)
