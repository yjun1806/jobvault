// jobvault 판. PR이 main에 합쳐질 때마다 release 워크플로가 v0.1.N 태그를 붙이므로 가장 가까운 태그가 판이다.
// 태그를 못 읽으면(git이 없거나 태그 없이 받은 사본) package.json 값을 쓴다
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function readVersion(root: string): string {
  const r = spawnSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], { cwd: root, encoding: 'utf8' })
  const tag = r.status === 0 ? r.stdout.trim() : ''
  if (/^v\d+\.\d+\.\d+$/.test(tag)) return tag.slice(1)
  return (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string }).version
}
