// 커밋에 내 데이터(data/)가 섞이지 않게 막는다.
import { execFileSync } from 'node:child_process'

const staged = execFileSync('git', ['diff', '--cached', '--name-only', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)

const blocked = staged.filter((p) => p === 'data' || p.startsWith('data/') || p.startsWith('data.backup-'))

if (blocked.length > 0) {
  console.error('커밋에 내 데이터가 들어 있습니다. data/ 폴더는 git에 올리지 않습니다.')
  for (const p of blocked) console.error(`  ${p}`)
  console.error('git restore --staged <파일> 로 빼고 다시 커밋해 주세요.')
  process.exit(1)
}
