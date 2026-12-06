import { describe, it, expect } from 'vitest'
import { plist, LABEL } from '../scripts/cli/autostart.ts'

describe('로그인 때 켜기 plist', () => {
  const xml = plist({ root: '/Users/a b/jobvault', node: '/opt/node/bin/node', port: 4777, path: '/opt/node/bin:/usr/bin', log: '/Users/a b/Library/Logs/jobvault.log' })

  it('실행기를 브라우저 없이, 정한 포트로 부른다', () => {
    expect(xml).toContain(`<string>${LABEL}</string>`)
    expect(xml).toContain('<string>/opt/node/bin/node</string>')
    expect(xml).toContain('<string>/Users/a b/jobvault/scripts/launch.ts</string>')
    expect(xml).toMatch(/<string>--no-open<\/string>\s*<string>--port<\/string>\s*<string>4777<\/string>/)
  })

  it('켤 때의 PATH를 넣는다(launchd 기본 PATH에는 에이전트가 없다)', () => {
    expect(xml).toMatch(/<key>PATH<\/key><string>\/opt\/node\/bin:\/usr\/bin<\/string>/)
  })

  it('스스로 끈 것(정상 종료)은 다시 켜지 않고, 죽은 것만 다시 켠다', () => {
    expect(xml).toMatch(/<key>KeepAlive<\/key>\s*<dict>\s*<key>SuccessfulExit<\/key><false\/>/)
  })

  it('XML 특수 문자를 이스케이프한다', () => {
    const x = plist({ root: '/tmp/R&D <x>', node: '/n', port: 1, path: '/p', log: '/l' })
    expect(x).toContain('/tmp/R&amp;D &lt;x&gt;')
    expect(x).not.toContain('R&D')
  })
})
