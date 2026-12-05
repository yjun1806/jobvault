import { describe, expect, it } from 'vitest'
import { parseRunLog } from '../src/server/runlog.ts'

const lines = (...xs: unknown[]) => xs.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n')

describe('parseRunLog', () => {
  it('Claude Code 기록에서 말, 도구, 오류, 끝을 읽는다', () => {
    const out = parseRunLog(lines(
      '$ claude -p …',
      '지시문 줄',
      { type: 'system', subtype: 'init' },
      { type: 'assistant', message: { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '이력서를 읽겠습니다' }] } },
      { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'data/resumes/CV-0001/a.pdf' } }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', content: '이력서 본문', is_error: false }] } },
      { type: 'user', message: { content: [{ type: 'tool_result', content: 'Exit code 1', is_error: true }] } },
      { type: 'result', subtype: 'success', is_error: false },
      '[끝남: 종료 코드 0]',
    ))
    expect(out.map((l) => l.kind)).toEqual(['say', 'tool', 'error', 'done'])
    expect(out[1]).toMatchObject({ text: '파일 읽기', detail: 'data/resumes/CV-0001/a.pdf' })
    // 성공한 도구 결과(이력서 본문 같은 것)는 화면에 내보내지 않는다
    expect(JSON.stringify(out)).not.toContain('이력서 본문')
  })

  it('Codex 기록에서 말, 명령, 실패를 읽는다', () => {
    const out = parseRunLog(lines(
      { type: 'thread.started' },
      { type: 'item.completed', item: { type: 'agent_message', text: '공고를 찾겠습니다' } },
      { type: 'item.completed', item: { type: 'command_execution', command: 'pnpm -s check', exit_code: 1, aggregated_output: '오류 2건' } },
      { type: 'turn.failed', error: { message: 'model not supported' } },
    ))
    expect(out.map((l) => l.kind)).toEqual(['say', 'tool', 'error', 'error'])
    expect(out[3]!.detail).toBe('model not supported')
  })
})
