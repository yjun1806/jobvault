// Claude Code PostToolUse 훅. 에이전트가 도구를 쓴 직후 data/를 검사하고,
// 오류가 있으면 종료 코드 2와 함께 내용을 에이전트에게 돌려보내 고치게 한다.
import { readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { check } from '../../src/core/check.ts'
import { dataRoot } from '../../src/core/store.ts'
import { existsSync } from 'node:fs'

type HookInput = { tool_name?: string; tool_input?: { file_path?: string; command?: string } ; cwd?: string }

let input: HookInput = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8')) as HookInput
} catch {
  process.exit(0)
}

const projectDir = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd()
process.chdir(projectDir)
const root = dataRoot()
if (!existsSync(root)) process.exit(0)

let only: string[] | undefined
const tool = input.tool_name ?? ''
if (tool === 'Bash') {
  // 명령이 data를 건드렸는지 알 수 없으니 전체를 본다(파일이 적어 빠르다)
  const cmd = input.tool_input?.command ?? ''
  if (!/data|jv|>|mv |cp |rm |tee |sed |python|node/.test(cmd)) process.exit(0)
} else {
  const fp = input.tool_input?.file_path
  if (!fp) process.exit(0)
  const rel = relative(root, resolve(fp)).split(sep).join('/')
  if (rel.startsWith('..')) process.exit(0)
  only = [rel]
}

const errors = check(root, { onlyFiles: only }).issues.filter((i) => i.level === 'error')
if (errors.length === 0) process.exit(0)

const lines = errors.slice(0, 30).map((i) => `- ${i.file}${i.path ? ` ${i.path}` : ''}: ${i.message}${i.hint ? ` (${i.hint})` : ''}`)
console.error([
  `jobvault 데이터 검사에서 오류 ${errors.length}개가 나왔습니다. data/ 파일은 jv 도구로만 고쳐 주세요(pnpm jv help).`,
  ...lines,
  errors.length > 30 ? `- 외 ${errors.length - 30}개. pnpm check 로 전체를 보세요.` : '',
].filter(Boolean).join('\n'))
process.exit(2)
