// 찾는 조건 중 「검색에 쓰는 칸」의 지문. 이 값이 같으면 사이트 검색 인자와 「보고 뺀 공고」 기록을 그대로 쓴다.
// 출퇴근 한도나 연봉 하한처럼 검색에 안 쓰는 칸을 고쳐도 바뀌지 않는다
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { abs, readJson } from './store.ts'

const sorted = (xs: unknown) => (Array.isArray(xs) ? [...xs].map(String).sort() : [])

export function prefsKeyOf(p: Record<string, unknown> | null): string | null {
  if (!p) return null
  const r = (p.experienceRange ?? {}) as Record<string, unknown>
  const basis = {
    roles: sorted(p.roles),
    experience: [r.min ?? null, r.max ?? null, Boolean(r.includeAny)],
    locations: sorted(p.locations),
    remote: p.remote ?? null,
    employmentTypes: sorted(p.employmentTypes),
    avoid: sorted(p.avoid),
  }
  return createHash('sha1').update(JSON.stringify(basis)).digest('hex').slice(0, 12)
}

export function currentPrefsKey(root: string): string | null {
  const path = abs(root, 'profile/preferences.json')
  return existsSync(path) ? prefsKeyOf(readJson(path) as Record<string, unknown>) : null
}
