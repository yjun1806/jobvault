import { describe, expect, it } from 'vitest'
import { parseRunLog } from '../src/server/runlog.ts'

const result = (content: string) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', is_error: true, content }] } })

describe('막힌 명령은 실패로 보이지 않는다', () => {
  it('허용 목록 밖의 명령은 건너뜀으로 적는다', () => {
    const [l] = parseRunLog(result('Permission to use Bash with command cat data/settings.json has been denied.'))
    expect(l).toMatchObject({ kind: 'tool', text: '허용되지 않은 명령이라 건너뜀', detail: 'cat data/settings.json' })
  })
  it('다른 오류는 그대로 실패로 적는다', () => {
    const [l] = parseRunLog(result('Error: ENOENT'))
    expect(l).toMatchObject({ kind: 'error', text: '도구가 실패했습니다' })
  })
})
