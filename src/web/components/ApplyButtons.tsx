// 공고에서 지원으로 이어지는 버튼: 원문 열기와 지원 준비 기록, 「지원하셨나요?」 확인
import { PaperPlaneTilt } from '@phosphor-icons/react'
import type { Application, Job } from '../lib/types.ts'
import { api } from '../lib/api.ts'
import { appliedPatch } from '../lib/apply.ts'
import { applyUrl } from '../lib/today.ts'
import { todayIso } from '../lib/format.ts'
import { useSave, SaveStatus } from './forms.tsx'

// 원문 공고를 새 탭으로 열고, 지원 기록이 없으면 준비 중으로 만든다
export function ApplyOriginalButton({ job, small }: { job: Job; small?: boolean }) {
  const save = useSave()
  const go = () => {
    const url = applyUrl(job)
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
    void save.run(
      () => api.addApplication({ companyId: job.companyId, title: job.title, jobId: job.id, channel: job.sources[0] ? `${job.sources[0].site} 지원` : null }),
      '지원 준비 기록을 만들었습니다',
    )
  }
  return (
    <>
      <SaveStatus state={save.state} />
      <button type="button" className={`ui-btn ui-btn--primary${small ? ' ui-btn--sm' : ''}`} onClick={go}>
        <PaperPlaneTilt size={small ? 16 : 18} aria-hidden />원문에서 지원하기
      </button>
    </>
  )
}

// 준비 중인 지원 기록에 「지원하셨나요?」를 묻는다. 「지원했어요」는 지원일을 오늘로 넣는다
export function AppliedAsk({ app, onLater }: { app: Application; onLater: () => void }) {
  const save = useSave()
  return (
    <span className="app-applyask" role="group" aria-label="지원 여부">
      <span className="app-applyask__q">지원하셨나요?</span>
      <SaveStatus state={save.state} />
      <button type="button" className="ui-btn ui-btn--primary ui-btn--sm" onClick={() => void save.run(() => api.patchApplication(app.id, appliedPatch(app, todayIso())), '지원함으로 바꿨습니다')}>지원했어요</button>
      <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={onLater}>아직</button>
    </span>
  )
}
