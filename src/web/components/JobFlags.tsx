// 공고 이름 옆 표시: NEW(들어온 뒤 아직 안 연 공고), UP(최신화에서 바뀐 뒤 아직 안 연 공고), 마감(모든 출처가 닫힘)
import type { Job } from '../lib/types.ts'

export function jobFlags(j: Job) {
  const isNew = j.triage === 'new' && j.viewedAt === null
  const isUp = j.change !== null && (j.viewedAt === null || j.change.at > j.viewedAt)
  const isClosed = j.sources.length > 0 && j.sources.every((s) => !s.open)
  return { isNew, isUp, isClosed }
}

export function JobFlags({ job }: { job: Job }) {
  const f = jobFlags(job)
  return (
    <>
      {f.isClosed ? <span className="app-flag app-flag--closed">마감</span> : null}
      {f.isNew ? <span className="app-flag app-flag--new">NEW</span> : null}
      {f.isUp && !f.isNew ? <span className="app-flag app-flag--up" title={`바뀐 곳: ${job.change!.fields.join(', ')}`}>UP</span> : null}
    </>
  )
}
