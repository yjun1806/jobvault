// pnpm install 때 git pre-commit 훅을 설치한다.
// 훅은 저장소의 검사(scripts/git/pre-commit.ts)를 돌린 뒤,
// 사용자가 따로 둔 .git/hooks/pre-commit.local 이 있으면 그것도 돌린다.
import { existsSync, mkdirSync, writeFileSync, chmodSync } from 'node:fs'
import { join } from 'node:path'

const gitDir = join(process.cwd(), '.git')
if (!existsSync(gitDir)) {
  // 압축 파일로 받은 경우처럼 git 저장소가 아니면 건너뛴다
  process.exit(0)
}

const hooksDir = join(gitDir, 'hooks')
mkdirSync(hooksDir, { recursive: true })

const hook = `#!/bin/sh
# jobvault가 설치한 훅. pnpm install 때마다 다시 쓴다.
node scripts/git/pre-commit.ts || exit 1
if [ -x .git/hooks/pre-commit.local ]; then
  .git/hooks/pre-commit.local || exit 1
fi
`
const target = join(hooksDir, 'pre-commit')
writeFileSync(target, hook)
chmodSync(target, 0o755)
