// career-list.ts 와 career-detail.ts 가 같이 쓰는 도구.
import { spawnSync } from 'node:child_process'

export type Kind = 'greeting' | 'greenhouse' | 'lever' | 'own'

// jv watch add 가 watchlist.json 의 kind 를 정하는 규칙과 같다
export function detectKind(url: string): Kind {
  if (/greetinghr\.com/.test(url)) return 'greeting'
  if (/greenhouse\.io/.test(url)) return 'greenhouse'
  if (/lever\.co/.test(url)) return 'lever'
  return 'own'
}

export function fail(step: string, message: string, extra: Record<string, unknown> = {}): never {
  console.log(JSON.stringify({ ok: false, step, message, ...extra }))
  process.exit(1)
}

// ego-browser nodejs 에 스크립트를 표준 입력으로 넘긴다. 스크립트는 결과를 "@@RESULT@@" 뒤에 한 줄 JSON으로 찍는다
export function runEgo(script: string, timeout: number): unknown {
  const r = spawnSync('ego-browser', ['nodejs'], { input: script, encoding: 'utf8', timeout })
  if (r.error) {
    fail('ego-browser', `ego-browser를 실행하지 못했습니다: ${r.error.message}. ego lite가 깔려 있는지 확인하거나, 에이전트의 브라우저로 SKILL.md의 순서를 직접 따라 주세요`)
  }
  // ego-browser는 스크립트의 출력을 표준 오류로 내보내기도 한다. 둘 다 본다
  const line = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').find((l) => l.startsWith('@@RESULT@@'))
  if (!line) fail('ego-browser', '결과를 받지 못했습니다', { stderr: (r.stderr ?? '').slice(-600) })
  return JSON.parse(line.slice('@@RESULT@@'.length))
}

// HTML을 읽을 수 있는 글로 바꾼다. 공개 API가 돌려준 본문(HTML)에 쓴다
export function htmlToText(html: string): string {
  const decoded = html.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  return decoded
    .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}
