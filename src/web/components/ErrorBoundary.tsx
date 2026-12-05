// 화면 하나가 오류로 멈춰도 앱 전체가 하얘지지 않게 막는다
import { Component, type ReactNode } from 'react'
import { WarningCircle } from '@phosphor-icons/react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="ui-alert ui-alert--danger" role="alert">
        <WarningCircle size={20} aria-hidden />
        <div className="ui-alert__body">
          <div className="ui-alert__title">이 화면을 그리지 못했습니다</div>
          <div className="ui-alert__text">화면 코드를 새로 빌드했거나 오류가 났습니다. 새로고침하면 대부분 다시 뜹니다.</div>
          <code className="app-runlog__detail">{error.message}</code>
          <div><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => window.location.reload()}>새로고침</button></div>
        </div>
      </div>
    )
  }
}
