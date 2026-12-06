// 같은 공고일 수 있는 쌍을 알리고, 합치거나 따로 두게 한다
import { Copy } from '@phosphor-icons/react'
import type { Job } from '../../lib/types.ts'
import { api } from '../../lib/api.ts'
import { useSave, SaveStatus } from '../../components/forms.tsx'

export function DuplicateAlert({ pairs, coName }: { pairs: (readonly [Job, Job])[]; coName: (id: string) => string }) {
  const save = useSave()
  return (
    <div className="ui-alert ui-alert--warning" role="status">
      <Copy size={20} aria-hidden />
      <div className="ui-alert__body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="ui-alert__title">같은 공고일까요?</div>
        {pairs.slice(0, 3).map(([a, b]) => {
          const src = (j: Job) => j.sources.map((x) => x.site).join(', ')
          return (
            <div key={`${a.id}-${b.id}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div className="ui-alert__text">{coName(a.companyId)} 「{b.title}」({src(b)})와 「{a.title}」({src(a)})의 회사가 같고 직무명이 비슷합니다.</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => void save.run(() => api.mergeJobs(b.id, a.id), '한 공고로 합쳤습니다')}>한 공고로 합치기</button>
                <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => void save.run(() => api.dismissDuplicate(a.id, b.id), '따로 두었습니다')}>따로 두기</button>
              </div>
            </div>
          )
        })}
        <SaveStatus state={save.state} />
      </div>
    </div>
  )
}
