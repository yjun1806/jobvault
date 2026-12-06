// 공고 이름 옆 표시: NEW(들어온 뒤 아직 안 연 공고), UP(최신화에서 바뀐 뒤 아직 안 연 공고), 마감(모든 출처가 닫힘)
import type { Job } from '../lib/types.ts'
import { isNew, isOpen, isUp } from '../../shared/jobState.ts'

export function jobFlags(j: Job) {
  return { isNew: isNew(j), isUp: isUp(j), isClosed: !isOpen(j) }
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
