// 공고 고르기 앞의 기계 거르기. 찾는 조건과 분명히 어긋나는 것만 뺀다(애매하면 남겨 에이전트가 본다).
// 마감, 고용 형태(계약직, 인턴 등), 경력 하한이 조건의 최대보다 큰 것. 빠진 공고는 seen.jsonl 에 남아 다음 실행에 다시 읽지 않는다
import { listInbox, inboxDetail } from './inbox.ts'
import { addSeen } from './seen.ts'
import { abs, readJson } from './store.ts'
import { existsSync } from 'node:fs'
import * as s from '../shared/schema/index.ts'
import type { z } from 'zod'

type Prefs = z.infer<typeof s.preferences>

type Detail = {
  closed?: unknown
  employmentType?: unknown
  title?: unknown
  experience?: { min?: unknown; max?: unknown; any?: unknown; newGradOk?: unknown } | null
}

const TYPE_LABEL: Record<string, string> = { contract: '계약직', intern: '인턴', 'part-time': '파트타임', freelance: '프리랜서', 'full-time': '정규직' }

// 뺄 까닭. 없으면 null(남긴다)
export function mismatchReason(d: Detail, listTitle: string, prefs: Prefs): { reason: 'closed' | 'mismatch'; note: string } | null {
  if (d.closed === true) return { reason: 'closed', note: '마감' }
  const type = typeof d.employmentType === 'string' ? d.employmentType : null
  if (type && type in TYPE_LABEL && !prefs.employmentTypes.includes(type as Prefs['employmentTypes'][number])) {
    return { reason: 'mismatch', note: `고용 형태 ${TYPE_LABEL[type]}` }
  }
  // 고용 형태 칸이 비어도 제목에 인턴이라고 적힌 것
  const title = `${typeof d.title === 'string' ? d.title : ''} ${listTitle}`
  if (!prefs.employmentTypes.includes('intern') && /\[?인턴\]?|\bintern(ship)?\b/i.test(title) && !/인턴\s*(경험|우대)/.test(title)) {
    return { reason: 'mismatch', note: '인턴 공고' }
  }
  const e = d.experience
  const min = typeof e?.min === 'number' ? e.min : null
  if (e && e.any !== true && min !== null && min > prefs.experienceRange.max) {
    return { reason: 'mismatch', note: `경력 ${min}년 이상` }
  }
  return null
}

export function prefilterInbox(root: string, by: string): { removed: { url: string; title: string; note: string }[]; left: number } {
  const p = abs(root, 'profile/preferences.json')
  if (!existsSync(p)) return { removed: [], left: listInbox(root).length }
  const prefs = s.preferences.parse(readJson(p))
  const out: { url: string; skill: string; title: string; reason: 'closed' | 'mismatch'; note: string }[] = []
  const items = listInbox(root)
  for (const it of items) {
    const d = inboxDetail(root, it.url)?.detail as Detail | undefined
    if (!d) continue
    const why = mismatchReason(d, it.title, prefs)
    if (why) out.push({ url: it.url, skill: it.skill, title: it.title, ...why })
  }
  if (out.length) addSeen(root, out, by)
  return { removed: out.map(({ url, title, note }) => ({ url, title, note })), left: items.length - out.length }
}
