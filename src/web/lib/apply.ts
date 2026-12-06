// 「지원했어요」가 지원 기록에 쓰는 값. 단계와 이력서 자동 붙이기는 서버가 따라 처리한다
import type { Application } from './types.ts'

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

export function appliedPatch(app: Pick<Application, 'events'>, today: string, at: string = nowIso()) {
  return {
    stage: 'applied' as const,
    appliedAt: today,
    events: [...app.events, { at, title: '지원했다', note: '', tone: 'info' as const }],
  }
}
