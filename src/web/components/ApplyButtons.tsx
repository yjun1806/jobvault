// 공고에서 지원으로 이어지는 버튼: 원문 열기와 지원 준비 기록, 「지원하셨나요?」 확인
import { useRef } from 'react'
import { PaperPlaneTilt } from '@phosphor-icons/react'
import type { Application, Job } from '../lib/types.ts'
import { api } from '../lib/api.ts'
import { appliedPatch } from '../lib/apply.ts'
import { applySource } from '../lib/today.ts'
import { todayIso } from '../lib/format.ts'
import { useSave, SaveStatus } from './forms.tsx'

// 원문 공고를 새 탭으로 열고, 지원 기록이 없으면 준비 중으로 만든다. 저장하는 동안은 다시 누를 수 없다
export function ApplyOriginalButton({ job, small }: { job: Job; small?: boolean }) {
  const save = useSave()
  const saving = save.state.status === 'saving'
  // 같은 순간에 두 번 눌려도 기록은 하나만 만든다(화면이 다시 그려지기 전에는 saving이 아직 거짓이다)
  const busy = useRef(false)
  const go = () => {
    if (busy.current) return
    busy.current = true
    const source = applySource(job)
    if (source) window.open(source.url, '_blank', 'noopener,noreferrer')
    void save.run(
      () => api.addApplication({ companyId: job.companyId, title: job.title, jobId: job.id, channel: source ? `${source.site} 지원` : null }),
      '지원 준비 기록을 만들었습니다',
    ).finally(() => { busy.current = false })
  }
  return (
    <>
      <SaveStatus state={save.state} />
      <button type="button" className={`ui-btn ui-btn--primary${small ? ' ui-btn--sm' : ''}`} disabled={saving} onClick={go}>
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
