// 에이전트 실행 기록(runs/<id>.log)을 사람이 읽을 줄로 바꾼다.
// Claude Code(-p --output-format stream-json)와 Codex(exec --json) 두 형식을 읽는다
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runId } from '../shared/schema/common.ts'

export type LogLine = { kind: 'say' | 'tool' | 'error' | 'done'; text: string; detail?: string }

const MAX_TEXT = 600

// 에이전트 말의 마크다운 기호(굵게, 코드)를 걷어 낸다. 화면은 글자만 보인다
function plain(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1')
}

function short(s: string, n = MAX_TEXT): string {
  const t = s.trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}

// 도구 호출을 한 줄로: 무엇을 했는지만 보인다
function describeTool(name: string, input: Record<string, unknown>): LogLine {
  const str = (k: string) => (typeof input[k] === 'string' ? (input[k] as string) : '')
  switch (name) {
    case 'Bash': return { kind: 'tool', text: '명령 실행', detail: short(str('command'), 300) }
    case 'Read': return { kind: 'tool', text: '파일 읽기', detail: str('file_path') }
    case 'Write': return { kind: 'tool', text: '파일 쓰기', detail: str('file_path') }
    case 'Edit': return { kind: 'tool', text: '파일 고치기', detail: str('file_path') }
    case 'Glob': return { kind: 'tool', text: '파일 찾기', detail: str('pattern') }
    case 'Grep': return { kind: 'tool', text: '내용 찾기', detail: str('pattern') }
    case 'WebFetch': return { kind: 'tool', text: '웹 페이지 읽기', detail: str('url') }
    case 'WebSearch': return { kind: 'tool', text: '웹 검색', detail: str('query') }
    case 'Skill': return { kind: 'tool', text: '스킬 쓰기', detail: str('skill') }
    case 'TodoWrite': return { kind: 'tool', text: '할 일 정리' }
    default: return { kind: 'tool', text: name }
  }
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((c) => (c && typeof c === 'object' && 'text' in c ? String((c as { text: unknown }).text) : '')).join('\n')
  return ''
}

// Claude Code stream-json 한 줄
function fromClaude(j: Record<string, unknown>): LogLine[] {
  const out: LogLine[] = []
  const msg = j.message as { content?: unknown[] } | undefined
  if (j.type === 'assistant' && Array.isArray(msg?.content)) {
    for (const c of msg.content as Record<string, unknown>[]) {
      if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) out.push({ kind: 'say', text: short(plain(c.text)) })
      if (c.type === 'tool_use') out.push(describeTool(String(c.name), (c.input ?? {}) as Record<string, unknown>))
    }
  } else if (j.type === 'user' && Array.isArray(msg?.content)) {
    // 도구 결과는 오류일 때만 보인다(이력서 내용 같은 긴 결과를 화면에 쏟지 않는다)
    for (const c of msg.content as Record<string, unknown>[]) {
      if (c.type === 'tool_result' && c.is_error) {
        const text = resultText(c.content)
        // 허용 목록 밖의 명령이 막힌 것은 실패가 아니다. 에이전트는 허용된 도구로 바꿔 이어 간다
        if (/^Permission to use .+ has been denied|requires approval/i.test(text)) out.push({ kind: 'tool', text: '허용되지 않은 명령이라 건너뜀', detail: short(text.replace(/^Permission to use \w+ with command /, '').replace(/ has been denied\.?$/, ''), 200) })
        else out.push({ kind: 'error', text: '도구가 실패했습니다', detail: short(text, 300) })
      }
    }
  } else if (j.type === 'result') {
    if (j.is_error || (typeof j.subtype === 'string' && j.subtype !== 'success')) out.push({ kind: 'error', text: '에이전트가 실패로 끝났습니다', detail: short(String(j.result ?? j.subtype ?? ''), 300) })
    else out.push({ kind: 'done', text: '에이전트가 일을 마쳤습니다' })
  }
  return out
}

// Codex exec --json 한 줄
function fromCodex(j: Record<string, unknown>): LogLine[] {
  const item = j.item as Record<string, unknown> | undefined
  if (j.type === 'item.completed' && item) {
    switch (item.type) {
      case 'agent_message': return typeof item.text === 'string' && item.text.trim() ? [{ kind: 'say', text: short(plain(item.text)) }] : []
      case 'command_execution': {
        const failed = typeof item.exit_code === 'number' && item.exit_code !== 0
        const line: LogLine = { kind: 'tool', text: '명령 실행', detail: short(String(item.command ?? ''), 300) }
        return failed ? [line, { kind: 'error', text: `명령이 실패했습니다(종료 코드 ${String(item.exit_code)})`, detail: short(String(item.aggregated_output ?? ''), 300) }] : [line]
      }
      case 'file_change': return [{ kind: 'tool', text: '파일 고치기', detail: Array.isArray(item.changes) ? item.changes.map((c) => String((c as { path?: unknown }).path ?? '')).join(', ') : undefined }]
      case 'web_search': return [{ kind: 'tool', text: '웹 검색', detail: String(item.query ?? '') }]
      case 'mcp_tool_call': return [{ kind: 'tool', text: String(item.tool ?? '도구') }]
      case 'error': return [{ kind: 'error', text: '오류', detail: short(String(item.message ?? ''), 300) }]
      default: return []
    }
  }
  if (j.type === 'turn.failed') return [{ kind: 'error', text: '에이전트가 실패로 끝났습니다', detail: short(String((j.error as { message?: unknown } | undefined)?.message ?? ''), 300) }]
  if (j.type === 'error') return [{ kind: 'error', text: '오류', detail: short(String(j.message ?? ''), 300) }]
  if (j.type === 'turn.completed') return [{ kind: 'done', text: '에이전트가 일을 마쳤습니다' }]
  return []
}

export function parseRunLog(text: string): LogLine[] {
  const out: LogLine[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line.startsWith('{')) continue // 맨 앞의 실행 명령과 지시문, 끝 표시는 건너뛴다
    let j: Record<string, unknown>
    try {
      j = JSON.parse(line) as Record<string, unknown>
    } catch {
      continue
    }
    // 서버가 남긴 기계 단계의 진행 줄
    if (j.type === 'jobvault' && typeof j.text === 'string') { out.push({ kind: 'tool', text: short(j.text, 300) }); continue }
    out.push(...(typeof j.type === 'string' && (j.type.startsWith('item.') || j.type.startsWith('turn.') || j.type === 'thread.started' || j.type === 'error') ? fromCodex(j) : fromClaude(j)))
  }
  return out
}

// 실행 id 규칙은 스키마를 따른다(같은 초에 둘이 시작하면 RUN-…-2 처럼 꼬리가 붙는다)
export function readRunLog(root: string, id: string): LogLine[] | null {
  if (!runId.safeParse(id).success) return null
  const file = join(root, 'runs', `${id}.log`)
  if (!existsSync(file)) return null
  return parseRunLog(readFileSync(file, 'utf8'))
}
